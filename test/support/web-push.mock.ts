// Web Push 4 usa ESM y las pruebas de Jest se ejecutan en CommonJS.
// Los casos que verifican el adaptador pueden definir sus propias respuestas.
jest.mock('web-push', () => ({
  setVapidDetails: jest.fn(),
  sendNotification: jest.fn().mockRejectedValue(new Error('Web Push simulado')),
}));
