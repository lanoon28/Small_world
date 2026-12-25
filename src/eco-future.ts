// 지금 자연을 복제해 앞날을 빨리 내다본다. 서버가 멈칫하지 않게 따로 떨어진 스레드에서 돈다.
import { parentPort, workerData } from 'node:worker_threads';
import { advanceNature, type World, type WorldEvent } from './sim/world.ts';

const { world, days } = workerData as { world: World; days: number };
const events: WorldEvent[] = [];
advanceNature(world, days * 24, (e) => { if (e.type !== 'born' && e.type !== 'died') events.push(e); });
parentPort!.postMessage(events);
