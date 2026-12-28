Object.defineProperty(exports, "__esModule", {
    value: true
});
function _export(target, all) {
    for(var name in all)Object.defineProperty(target, name, { configurable: true, 
        enumerable: true,
        get: Object.getOwnPropertyDescriptor(all, name).get
    });
}
_export(exports, {
    get addCuratedListToUser () {
        return addCuratedListToUser;
    },
    get curatedListsService () {
        return curatedListsService;
    },
    get default () {
        return _default;
    },
    get getCuratedListById () {
        return getCuratedListById;
    },
    get getCuratedLists () {
        return getCuratedLists;
    },
    get loadCuratedListsData () {
        return loadCuratedListsData;
    }
});
const _fs = /*#__PURE__*/ _interop_require_default(require("fs"));
const _path = /*#__PURE__*/ _interop_require_default(require("path"));
function _interop_require_default(obj) {
    return obj && obj.__esModule ? obj : {
        default: obj
    };
}
const db = require('./db');
const curatedDataRaw = require('./curatedListsData.json');
function loadCuratedListsData() {
    try {
        const dir = typeof __dirname !== 'undefined' ? __dirname : _path.default.resolve('lib');
        const dataPath = _path.default.join(dir, 'curatedListsData.json');
        if (_fs.default.existsSync(dataPath)) {
            const content = _fs.default.readFileSync(dataPath, 'utf8');
            return JSON.parse(content);
        }
    } catch (err) {
        console.warn('[CuratedLists] Failed to load curatedListsData.json from disk, using bundled fallback:', err);
    }
    return Array.isArray(curatedDataRaw) ? curatedDataRaw : [];
}
function getCuratedLists(userCustomLists) {
    const lists = loadCuratedListsData();
    const existingNames = new Set((userCustomLists || []).map((l)=>(l.name || '').trim().toLowerCase()));
    return lists.map((l)=>({
            ...l,
            itemsCount: l.items ? l.items.length : 0,
            isAdded: existingNames.has((l.name || '').trim().toLowerCase())
        }));
}
function getCuratedListById(id) {
    const lists = loadCuratedListsData();
    return lists.find((l)=>l.id === id) || null;
}
async function addCuratedListToUser(userId, listId, database = db, checkMovieQualityFn) {
    if (!userId) {
        throw new Error('User identifier is required');
    }
    const curated = getCuratedListById(listId);
    if (!curated) {
        throw new Error(`Curated list with ID "${listId}" not found`);
    }
    const userLists = database.getCustomLists(userId) || [];
    let targetList = userLists.find((l)=>(l.name || '').trim().toLowerCase() === curated.name.trim().toLowerCase());
    if (!targetList) {
        targetList = await database.createCustomList(userId, {
            name: curated.name,
            emoji: curated.emoji || ''
        });
    }
    const targetListId = targetList.id;
    let addedMoviesCount = 0;
    let existingMoviesCount = 0;
    const existingUpdateOps = [];
    const newItemsToInsert = [];
    for (const item of curated.items){
        const existing = database.getItem(item.id, userId);
        if (existing) {
            existingMoviesCount++;
            const currentCustomLists = Array.isArray(existing.customLists) ? [
                ...existing.customLists
            ] : [];
            if (!currentCustomLists.includes(targetListId)) {
                currentCustomLists.push(targetListId);
                existingUpdateOps.push(Promise.resolve(database.updateItem(item.id, {
                    customLists: currentCustomLists
                }, userId)));
            }
        } else {
            addedMoviesCount++;
            newItemsToInsert.push({
                id: item.id,
                type: 'movie',
                name: item.name,
                year: item.year,
                releaseDate: item.releaseDate || item.released || null,
                poster: item.poster,
                banner: item.banner,
                genres: item.genres || [],
                description: item.description || '',
                imdbRating: item.imdbRating ? String(item.imdbRating) : '',
                has1080pPlus: false,
                bestQuality: 'Pending',
                streamCount: 0,
                customLists: [
                    targetListId
                ]
            });
        }
    }
    const cachedMap = newItemsToInsert.length > 0 && typeof database.getCachedMovies === 'function' ? await database.getCachedMovies(newItemsToInsert.map((i)=>i.id)) : new Map();
    const itemsMissingFreshQuality = [];
    let allNewItemsHitFreshCache = newItemsToInsert.length > 0;
    for (const newItem of newItemsToInsert){
        const cached = cachedMap.get(newItem.id);
        if (cached && cached.isFresh) {
            newItem.has1080pPlus = Boolean(cached.has1080pPlus);
            newItem.bestQuality = cached.bestQuality || 'Pending';
            newItem.hasAtmos = Boolean(cached.hasAtmos);
            newItem.audioFormat = cached.audioFormat || '';
            newItem.streamCount = Number(cached.streamCount || 0);
            newItem.lastChecked = cached.lastChecked;
            if (cached.readyAt) newItem.readyAt = cached.readyAt;
            if (!newItem.releaseDate && cached.releaseDate) newItem.releaseDate = cached.releaseDate;
        } else {
            allNewItemsHitFreshCache = false;
            itemsMissingFreshQuality.push(newItem);
        }
    }
    if (existingUpdateOps.length > 0) {
        await Promise.all(existingUpdateOps);
    }
    if (newItemsToInsert.length > 0) {
        if (typeof database.addItemsBatch === 'function') {
            await database.addItemsBatch(newItemsToInsert, userId, {
                skipMovieUpsert: allNewItemsHitFreshCache
            });
        } else {
            await Promise.all(newItemsToInsert.map((it)=>Promise.resolve(database.addItem(it, userId))));
        }
    }
    if (typeof checkMovieQualityFn === 'function' && itemsMissingFreshQuality.length > 0) {
        Promise.all(itemsMissingFreshQuality.map((item)=>checkMovieQualityFn(item.id, 'movie', item.name).then((q)=>q && !q.error ? {
                    ...item,
                    has1080pPlus: q.has1080pPlus,
                    bestQuality: q.bestQuality,
                    hasAtmos: Boolean(q.hasAtmos),
                    audioFormat: q.audioFormat || '',
                    streamCount: q.streamCount,
                    lastChecked: q.checkedAt,
                    ...q.released ? {
                        releaseDate: q.released
                    } : {}
                } : null).catch(()=>null))).then((checkedList)=>{
            const valid = checkedList.filter(Boolean);
            if (valid.length === 0) return;
            if (typeof database.bulkUpsertMovies === 'function') {
                return database.bulkUpsertMovies(valid);
            }
            return Promise.all(valid.map((v)=>database.updateItem(v.id, {
                    has1080pPlus: v.has1080pPlus,
                    bestQuality: v.bestQuality,
                    streamCount: v.streamCount,
                    lastChecked: v.lastChecked,
                    ...v.releaseDate ? {
                        releaseDate: v.releaseDate
                    } : {}
                }, userId)));
        }).catch(()=>{});
    }
    return {
        success: true,
        list: {
            ...targetList,
            itemsCount: (targetList.itemsCount || 0) + addedMoviesCount
        },
        addedMoviesCount,
        existingMoviesCount
    };
}
const curatedListsService = {
    loadCuratedListsData,
    getCuratedLists,
    getCuratedListById,
    addCuratedListToUser
};
const _default = curatedListsService;
