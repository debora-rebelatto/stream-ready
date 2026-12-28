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
    get DISCOVERY_TTL_MS () {
        return DISCOVERY_TTL_MS;
    },
    get POPULAR_TRACKING_WINDOW_DAYS () {
        return POPULAR_TRACKING_WINDOW_DAYS;
    },
    get POPULAR_UPCOMING_WINDOW_DAYS () {
        return POPULAR_UPCOMING_WINDOW_DAYS;
    },
    get default () {
        return _default;
    },
    get discoverPopularNewReleases () {
        return discoverPopularNewReleases;
    },
    get getWindowBounds () {
        return getWindowBounds;
    },
    get isWithinPopularWindow () {
        return isWithinPopularWindow;
    },
    get popularReleasesService () {
        return popularReleasesService;
    },
    get syncPopularNewReleases () {
        return syncPopularNewReleases;
    }
});
const _qualityChecker = require("./qualityChecker");
const POPULAR_TRACKING_WINDOW_DAYS = 90;
const POPULAR_UPCOMING_WINDOW_DAYS = 60;
const DISCOVERY_TTL_MS = 6 * 60 * 60 * 1000;
const UNREADY_RECHECK_TTL_MS = 6 * 60 * 60 * 1000;
const READY_RECHECK_TTL_MS = 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const CONCURRENCY = 5;
const TMDB_GENRES = {
    28: 'Action',
    12: 'Adventure',
    16: 'Animation',
    35: 'Comedy',
    80: 'Crime',
    99: 'Documentary',
    18: 'Drama',
    10751: 'Family',
    14: 'Fantasy',
    36: 'History',
    27: 'Horror',
    10402: 'Music',
    9648: 'Mystery',
    10749: 'Romance',
    878: 'Sci-Fi',
    10770: 'TV Movie',
    53: 'Thriller',
    10752: 'War',
    37: 'Western'
};
function getWindowBounds(nowMs = Date.now()) {
    const cutoffMs = nowMs - POPULAR_TRACKING_WINDOW_DAYS * DAY_MS;
    const upcomingMs = nowMs + POPULAR_UPCOMING_WINDOW_DAYS * DAY_MS;
    return {
        todayStr: new Date(nowMs).toISOString().slice(0, 10),
        tomorrowStr: new Date(nowMs + DAY_MS).toISOString().slice(0, 10),
        cutoffDateStr: new Date(cutoffMs).toISOString().slice(0, 10),
        upcomingDateStr: new Date(upcomingMs).toISOString().slice(0, 10),
        fallbackCutoffIso: new Date(cutoffMs).toISOString()
    };
}
function isWithinPopularWindow(item, nowMs = Date.now()) {
    if (!item) return false;
    const { cutoffDateStr, upcomingDateStr, fallbackCutoffIso } = getWindowBounds(nowMs);
    const rawDate = item.releaseDate || item.released;
    if (rawDate) {
        const normalized = String(rawDate).slice(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(normalized)) {
            return normalized >= cutoffDateStr && normalized <= upcomingDateStr;
        }
    }
    if (item.year) {
        const yearMatch = String(item.year).match(/\d{4}/);
        if (yearMatch) {
            const releaseYear = parseInt(yearMatch[0], 10);
            const currentYear = new Date(nowMs).getUTCFullYear();
            if (releaseYear > 0 && releaseYear < currentYear - 1) {
                return false;
            }
        }
    }
    if (item.firstSeenAt) {
        try {
            return new Date(item.firstSeenAt).toISOString() >= fallbackCutoffIso;
        } catch  {
            return false;
        }
    }
    return true;
}
async function fetchJsonWithSignal(url, signal) {
    try {
        const res = await fetch(url, {
            signal
        });
        if (!res || !res.ok) return null;
        return await res.json();
    } catch  {
        return null;
    }
}
async function discoverFromTmdb(apiKey, { maxRecent = 36, maxUpcoming = 16, nowMs = Date.now() } = {}) {
    const controller = new AbortController();
    let timeout = null;
    try {
        timeout = setTimeout(()=>controller.abort(), 14000);
        if (timeout && typeof timeout.unref === 'function') {
            timeout.unref();
        }
        const { todayStr, tomorrowStr, cutoffDateStr, upcomingDateStr } = getWindowBounds(nowMs);
        const encodedKey = encodeURIComponent(apiKey);
        const recentUrls = [
            1,
            2
        ].map((page)=>`https://api.themoviedb.org/3/discover/movie?api_key=${encodedKey}&primary_release_date.gte=${cutoffDateStr}&primary_release_date.lte=${todayStr}&vote_count.gte=20&sort_by=popularity.desc&language=en-US&page=${page}`);
        const upcomingUrl = `https://api.themoviedb.org/3/discover/movie?api_key=${encodedKey}&primary_release_date.gte=${tomorrowStr}&primary_release_date.lte=${upcomingDateStr}&sort_by=popularity.desc&language=en-US&page=1`;
        const [recentP1, recentP2, upcomingP1] = await Promise.all([
            fetchJsonWithSignal(recentUrls[0], controller.signal),
            fetchJsonWithSignal(recentUrls[1], controller.signal),
            fetchJsonWithSignal(upcomingUrl, controller.signal)
        ]);
        const rawCandidates = [];
        const seenTmdbIds = new Set();
        const collect = (list, limit)=>{
            let count = 0;
            for (const m of list){
                if (count >= limit) break;
                if (!m || !m.id || seenTmdbIds.has(m.id)) continue;
                seenTmdbIds.add(m.id);
                rawCandidates.push(m);
                count++;
            }
        };
        collect([
            ...recentP1?.results || [],
            ...recentP2?.results || []
        ], maxRecent);
        collect(upcomingP1?.results || [], maxUpcoming);
        if (rawCandidates.length === 0) return [];
        const resolved = [];
        for(let i = 0; i < rawCandidates.length; i += CONCURRENCY){
            const chunk = rawCandidates.slice(i, i + CONCURRENCY);
            const batchResults = await Promise.all(chunk.map(async (m)=>{
                const ext = await fetchJsonWithSignal(`https://api.themoviedb.org/3/movie/${m.id}/external_ids?api_key=${encodedKey}`, controller.signal);
                const imdbId = ext?.imdb_id;
                if (!imdbId || !/^tt\d+$/i.test(imdbId)) return null;
                const releaseDate = m.release_date ? String(m.release_date).slice(0, 10) : null;
                const year = releaseDate ? releaseDate.slice(0, 4) : '';
                return {
                    id: imdbId,
                    tmdbId: Number(m.id),
                    type: 'movie',
                    name: m.title || m.original_title || imdbId,
                    year,
                    releaseDate,
                    poster: m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : '',
                    banner: m.backdrop_path ? `https://image.tmdb.org/t/p/original${m.backdrop_path}` : '',
                    genres: (m.genre_ids || []).map((gid)=>TMDB_GENRES[gid]).filter(Boolean),
                    description: m.overview || '',
                    imdbRating: m.vote_average ? Number(m.vote_average).toFixed(1) : '',
                    popularityScore: Number(m.popularity || 0)
                };
            }));
            for (const entry of batchResults){
                if (entry) resolved.push(entry);
            }
        }
        return resolved;
    } finally{
        if (timeout) clearTimeout(timeout);
    }
}
async function discoverFromCinemeta({ maxTotal = 36, nowMs = Date.now() } = {}) {
    const controller = new AbortController();
    let timeout = null;
    try {
        timeout = setTimeout(()=>controller.abort(), 10000);
        if (timeout && typeof timeout.unref === 'function') {
            timeout.unref();
        }
        const currentYear = new Date(nowMs).getUTCFullYear();
        const [yearData, topData] = await Promise.all([
            fetchJsonWithSignal(`https://v3-cinemeta.strem.io/catalog/movie/year/genre=${currentYear}.json`, controller.signal),
            fetchJsonWithSignal('https://v3-cinemeta.strem.io/catalog/movie/top.json', controller.signal)
        ]);
        const seenIds = new Set();
        const results = [];
        const candidates = [
            ...yearData?.metas || [],
            ...topData?.metas || []
        ];
        for(let i = 0; i < candidates.length && results.length < maxTotal; i++){
            const m = candidates[i];
            if (!m?.id || !/^tt\d+$/i.test(m.id) || seenIds.has(m.id)) continue;
            const yearStr = String(m.releaseInfo || m.year || '');
            const yearMatch = yearStr.match(/\d{4}/);
            const parsedYear = yearMatch ? parseInt(yearMatch[0], 10) : null;
            if (parsedYear !== null && parsedYear < currentYear - 1) continue;
            const rawRelease = m.released ? String(m.released).slice(0, 10) : null;
            if (rawRelease && !isWithinPopularWindow({
                releaseDate: rawRelease,
                year: yearStr
            }, nowMs)) {
                continue;
            }
            seenIds.add(m.id);
            results.push({
                id: m.id,
                type: 'movie',
                name: m.name || m.id,
                year: yearStr,
                releaseDate: rawRelease,
                poster: m.poster || '',
                banner: m.background || m.banner || '',
                genres: Array.isArray(m.genres) ? m.genres : [],
                description: m.description || '',
                imdbRating: m.imdbRating ? String(m.imdbRating) : '',
                popularityScore: Math.max(1, maxTotal - results.length)
            });
        }
        return results;
    } finally{
        if (timeout) clearTimeout(timeout);
    }
}
async function discoverPopularNewReleases(options = {}) {
    const apiKey = process.env.TMDB_API_KEY || process.env.VITE_TMDB_API_KEY;
    if (apiKey) {
        try {
            const tmdbResults = await discoverFromTmdb(apiKey, options);
            if (tmdbResults.length > 0) return tmdbResults;
        } catch (err) {
            console.warn('[PopularReleases] TMDB discovery failed, falling back to Cinemeta:', err?.message);
        }
    }
    return discoverFromCinemeta({
        maxTotal: (options.maxRecent || 36) + (options.maxUpcoming || 16),
        nowMs: options.nowMs
    });
}
function getLastCheckedMs(item) {
    if (!item?.lastChecked) return 0;
    const parsed = new Date(item.lastChecked).getTime();
    return Number.isNaN(parsed) ? 0 : parsed;
}
function needsQualityRefresh(item, nowMs) {
    const checkedMs = getLastCheckedMs(item);
    if (!checkedMs) return true;
    const ttl = item.has1080pPlus ? READY_RECHECK_TTL_MS : UNREADY_RECHECK_TTL_MS;
    return nowMs - checkedMs >= ttl;
}
async function syncPopularNewReleases({ forceDiscovery = false, checkBatchLimit = 15, maxDurationMs = 20000, repository, nowMs = Date.now(), sharedQualityCache }) {
    const startedAt = Date.now();
    const meta = typeof repository.loadPopularReleasesMeta === 'function' ? await repository.loadPopularReleasesMeta() : repository.getPopularReleasesMeta();
    let currentItems = await repository.getPopularReleases();
    let discoveredCount = 0;
    const shouldDiscover = forceDiscovery || currentItems.length === 0 || !meta.lastDiscoveryAt || nowMs - meta.lastDiscoveryAt >= DISCOVERY_TTL_MS;
    if (shouldDiscover) {
        const discovered = await discoverPopularNewReleases({
            nowMs
        });
        if (discovered.length > 0) {
            await repository.upsertPopularReleases(discovered);
            discoveredCount = discovered.length;
            await repository.setPopularReleasesLastDiscoveryAt(nowMs);
        }
    }
    const { cutoffDateStr, fallbackCutoffIso } = getWindowBounds(nowMs);
    const prunedCount = await repository.pruneExpiredPopularReleases(cutoffDateStr, fallbackCutoffIso);
    currentItems = await repository.getPopularReleases();
    const activeItems = currentItems.filter((item)=>isWithinPopularWindow(item, nowMs));
    const toCheck = activeItems.filter((item)=>needsQualityRefresh(item, nowMs)).sort((a, b)=>getLastCheckedMs(a) - getLastCheckedMs(b)).slice(0, checkBatchLimit);
    let checkedCount = 0;
    let newlyReadyCount = 0;
    let reusedFromSharedCacheCount = 0;
    const qualityPatches = [];
    for(let i = 0; i < toCheck.length; i += CONCURRENCY){
        if (maxDurationMs > 0 && Date.now() - startedAt >= maxDurationMs) {
            break;
        }
        const chunk = toCheck.slice(i, i + CONCURRENCY);
        await Promise.all(chunk.map(async (item)=>{
            try {
                let quality = sharedQualityCache?.get(item.id);
                if (quality && !quality.error) {
                    reusedFromSharedCacheCount++;
                } else {
                    quality = await (0, _qualityChecker.checkMovieQuality)(item.id, item.type || 'movie', item.name, item.year);
                    if (quality && !quality.error && sharedQualityCache) {
                        sharedQualityCache.set(item.id, quality);
                    }
                }
                if (!quality || quality.error) return;
                checkedCount++;
                const wasReady = Boolean(item.has1080pPlus);
                const patch = {
                    id: item.id,
                    name: item.name,
                    year: item.year,
                    poster: item.poster,
                    has1080pPlus: Boolean(quality.has1080pPlus),
                    bestQuality: quality.bestQuality || 'Pending',
                    hasAtmos: Boolean(quality.hasAtmos),
                    audioFormat: quality.audioFormat || '',
                    streamCount: Number(quality.streamCount || 0),
                    count1080pPlus: Number(quality.count1080pPlus || 0),
                    lastChecked: quality.checkedAt || new Date(nowMs).toISOString()
                };
                if (quality.released || item.releaseDate) {
                    patch.releaseDate = quality.released || item.releaseDate;
                }
                qualityPatches.push(patch);
                if (!wasReady && patch.has1080pPlus) {
                    newlyReadyCount++;
                }
            } catch (err) {
                console.warn(`[PopularReleases] Quality check skipped for ${item.id}:`, err?.message);
            }
        }));
    }
    if (qualityPatches.length > 0) {
        if (typeof repository.bulkUpdatePopularReleaseQualities === 'function') {
            await repository.bulkUpdatePopularReleaseQualities(qualityPatches);
        } else {
            await Promise.all(qualityPatches.map((p)=>repository.updatePopularReleaseQuality(p.id, p)));
        }
    }
    return {
        discoveredCount,
        prunedCount,
        checkedCount,
        reusedFromSharedCacheCount,
        newlyReadyCount,
        totalTracked: activeItems.length
    };
}
const popularReleasesService = {
    POPULAR_TRACKING_WINDOW_DAYS,
    POPULAR_UPCOMING_WINDOW_DAYS,
    DISCOVERY_TTL_MS,
    getWindowBounds,
    isWithinPopularWindow,
    discoverPopularNewReleases,
    syncPopularNewReleases
};
const _default = popularReleasesService;
