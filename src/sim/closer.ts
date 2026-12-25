/** 가까워질수록 더 가까워지기는 어렵다 */
export const closer = (bond: number, by: number): number => Math.round((bond + by * (1 - bond / 100)) * 10) / 10;
