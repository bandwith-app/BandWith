/**
 * OpenSheetMusicDisplay's types name jszip, whose own types bring in Node's
 * (setTimeout would then return an object all over the app). Nothing here
 * calls jszip: tsconfig's "paths" points the types at this instead.
 */
export default class JSZip {}
