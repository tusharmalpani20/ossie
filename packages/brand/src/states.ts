export const brandStates = ['curious', 'welcome', 'thinking', 'working', 'celebrate', 'wink', 'resting', 'encourage'] as const;
export type BrandState = typeof brandStates[number];
