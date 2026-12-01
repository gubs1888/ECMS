const app = require('../server/src/index');

module.exports = (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const path = url.searchParams.get('__ecms_path');
  if (url.pathname === '/api/dispatch' && path) {
    url.pathname = '/api/' + path;
  }
  url.searchParams.delete('__ecms_path');
  req.url = url.pathname + url.search;
  return app(req, res);
};
