// Worker thread that paints atlas detail tiles (atlas-tiles.js), keeping paint off the game server's event loop.
import {parentPort} from 'node:worker_threads';
import {drawTile} from './atlas-tiles.js';

parentPort.on('message', ({id, kind, z, x, y}) => {
  try { parentPort.postMessage({id, png: drawTile(kind, z, x, y)}); }
  catch (e) { parentPort.postMessage({id, error: String(e?.message ?? e)}); }
});
