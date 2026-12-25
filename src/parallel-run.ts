// 평행세계 하나를 따로 떨어진 프로세스에서 빨리 돌린다. 받은 복제본만 만지고, 원래 마을은 알지 못한다.
import { setPriority } from 'node:os';
import { simulate, type Job } from './parallel.ts';

try { setPriority(0, 10); } catch { /* 낮추지 못해도 돌아간다 */ }
process.on('message', (job: Job) => { process.send!({ id: job.id, ...simulate(job, (f) => process.send!({ id: job.id, progress: f })) }, undefined, undefined, () => process.exit(0)); });
process.on('disconnect', () => process.exit(0));
