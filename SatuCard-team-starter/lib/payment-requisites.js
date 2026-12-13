// Server-only recipient details supplied by the site owner for bank transfers.
export const TRANSFER_CARD = '4400430337683400';
export const TRANSFER_CARD_DISPLAY = TRANSFER_CARD.match(/.{4}/g).join(' ');
