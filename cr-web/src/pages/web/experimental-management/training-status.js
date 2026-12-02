// 同一训练房间只允许 0（未开始）→ 1（进行中）→ 2（已结束）。
// 详情查询、状态接口和 WebSocket 的响应可能乱序到达，旧响应不能覆盖新状态。
export function mergeTrainingStatus(current, incoming) {
  const status =
    typeof incoming === 'string' && /^[012]$/.test(incoming)
      ? Number(incoming)
      : incoming;
  if (![0, 1, 2].includes(status)) {
    return current;
  }
  return [0, 1, 2].includes(current) ? Math.max(current, status) : status;
}
