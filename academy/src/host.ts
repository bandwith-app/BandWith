/** The iPhone and iPad app opens the guide with `os=ios` (src/lib/academy.ts). The website never does. */
export const IN_IOS_APP = new URLSearchParams(location.search).get('os') === 'ios';
