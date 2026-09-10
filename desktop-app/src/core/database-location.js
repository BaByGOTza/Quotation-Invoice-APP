const fs = require('node:fs');
const path = require('node:path');

const CONFIG_FILE_NAME = 'database-location.txt';

function getDatabaseDirectory(userDataDirectory) {
  const fallback = userDataDirectory;
  const configPath = path.join(userDataDirectory, CONFIG_FILE_NAME);
  try {
    const configuredDirectory = fs.readFileSync(configPath, 'utf8').trim();
    return configuredDirectory || fallback;
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn(`Unable to read database location: ${error.message}`);
    return fallback;
  }
}

function getDatabaseLocationConfigPath(userDataDirectory) {
    return path.join(userDataDirectory, CONFIG_FILE_NAME);
  }

function setDatabaseDirectory(userDataDirectory, databaseDirectory) {
    fs.mkdirSync(userDataDirectory, { recursive: true });
    fs.mkdirSync(databaseDirectory, { recursive: true });
    fs.writeFileSync(getDatabaseLocationConfigPath(userDataDirectory), `${databaseDirectory}\n`, 'utf8');
  }

module.exports = { CONFIG_FILE_NAME, getDatabaseDirectory, getDatabaseLocationConfigPath, setDatabaseDirectory };
