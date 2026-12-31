// What is decided without touching anything: easy to test.
export const free = ({ bavail, blocks }) => bavail / blocks;
export const scarce = share => share < 0.1;
export const words = share => `${Math.round(share * 100)} % is free.`;
