const { HttpResponse } = require('selenium-webdriver/devtools/networkinterceptor');

// Simula fallos dentro del navegador: el servidor no recibe estas solicitudes.
async function interceptLogin(driver, origin) {
  const connection = await driver.createCDPConnection('page');
  const response = new HttpResponse(`${origin}/api/v1/users/login`);
  response.addHeaders('Content-Type', 'application/json');
  let count = 0;
  await driver.onIntercept(connection, response, () => { count += 1; });
  return {
    respond(status, message) {
      response.status = status;
      response.body = JSON.stringify({ status: 'error', message });
    },
    count: () => count,
    stop: () => connection.execute('Fetch.disable', {}, null),
  };
}

async function setOffline(driver, offline) {
  await driver.sendDevToolsCommand('Network.enable', {});
  await driver.sendDevToolsCommand('Network.emulateNetworkConditions',
    { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
}

module.exports = { interceptLogin, setOffline };
