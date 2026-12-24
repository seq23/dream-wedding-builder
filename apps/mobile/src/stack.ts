import { useWindowDimensions } from 'react-native';

// Past this text size two cards or buttons side by side are each too narrow for their words, and
// a word breaks in the middle ("don' / t" on an iPhone SE), so they go one above the other.
export const STACK_SCALE = 1.4;
export const useStacked = () => useWindowDimensions().fontScale > STACK_SCALE;
