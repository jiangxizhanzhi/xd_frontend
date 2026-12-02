import { request } from '@cyber/helper';

const requestOptions = () => ({ baseURL: '/api/ojj', intercept: true });
const prefix = '/cr/admin/xd_automatic';
const configPath = (id) => `${prefix}/configs/${encodeURIComponent(id)}`;

function unwrap(response) {
  const body = response && response.data;
  if (!body || (body.code && body.code !== 'OJ-000000')) {
    throw new Error((body && body.message) || '造数配置请求失败');
  }
  return body.data;
}

export function listDemoConfigs() {
  return request.get(`${prefix}/configs`, null, requestOptions()).then(unwrap);
}

export function getDemoOptions() {
  return request.get(`${prefix}/options`, null, requestOptions()).then(unwrap);
}

export function createDemoConfig(data) {
  return request.post(`${prefix}/configs`, data, requestOptions()).then(unwrap);
}

export function updateDemoConfig(id, data) {
  return request.put(configPath(id), data, requestOptions()).then(unwrap);
}

export function setDemoConfigEnabled(id, enabled, revision) {
  return request
    .put(`${configPath(id)}/enabled`, { enabled, revision }, requestOptions())
    .then(unwrap);
}

export function deleteDemoConfig(id, revision) {
  return request
    .delete(
      `${configPath(id)}?revision=${encodeURIComponent(revision)}`,
      null,
      requestOptions(),
    )
    .then(unwrap);
}

export function runDemoConfig(id) {
  return request
    .post(`${configPath(id)}/run`, null, requestOptions())
    .then(unwrap);
}
