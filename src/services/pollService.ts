import { api } from '../utils';

export const pollService = {
  getPollStatus: () => api.getPollStatus(),
  submitPollVote: (option: string, customText?: string) => api.submitPollVote(option, customText),
};
