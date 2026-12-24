// Where the app installed on a PC keeps its things.
const os = require('os');
const path = require('path');

const home = process.env.QUARCBET_HOME || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), '.local', 'share'), 'QuarcBet');

module.exports = {
  home,
  db: path.join(home, 'data', 'bet.db'),
  pid: path.join(home, 'server.pid'),
  log: path.join(home, 'logs', 'server.log'),
  web: process.env.QUARCBET_WEB || path.join(__dirname, '..', 'web'),
  port: Number(process.env.QUARCBET_PORT || 47813),
};
