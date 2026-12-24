// Fetch as the signed-in player: private pictures are served only with a session, and a plain image tag cannot send one.
export const signedFetch = (url, o = {}) => {
  let token = null; try { token = sessionStorage.getItem('token') ?? localStorage.getItem('token'); } catch { /* storage closed */ }
  return globalThis.fetch(url, {...o, headers: {...o.headers, ...(token ? {Authorization: 'Bearer ' + token} : {})}});
};
