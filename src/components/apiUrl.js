// ws://host:port/ws => http://host:port/api/v1, wss://… => https://…
export function toApiUrl(address) {
  return address.replace(/^ws/, "http").replace(/\/ws$/, "/api/v1");
}

export function toGetUrl(address, key) {
  return `${toApiUrl(address)}/get/${encodeURI(key)}`;
}
