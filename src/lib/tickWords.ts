/** The class for the words of a row in a list people tick: nothing when ticked (styles/unticked.css). */
export const tickWords = (ticked: boolean): string | undefined => (ticked ? undefined : 'bw-unticked');
