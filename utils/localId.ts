/** Board and roster IDs also need to work when the app is opened over LAN HTTP. */
export function createLocalId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
}
