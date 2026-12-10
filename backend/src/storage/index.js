const localStorageDriver = require('./localStorageDriver');
const cloudinaryStorageDriver = require('./cloudinaryStorageDriver');

const DRIVERS = {
  local: localStorageDriver,
  cloudinary: cloudinaryStorageDriver
};

function getStorageDriver(driverName = process.env.STORAGE_DRIVER || 'local') {
  const normalized = String(driverName || 'local').trim().toLowerCase();
  const driver = DRIVERS[normalized];
  if (!driver) {
    throw new Error(`STORAGE_DRIVER không được hỗ trợ: ${normalized}`);
  }
  return driver;
}

const defaultDriver = getStorageDriver();

module.exports = {
  driverName: defaultDriver.name,
  save: (...args) => defaultDriver.save(...args),
  getUrl: (...args) => defaultDriver.getUrl(...args),
  remove: (...args) => defaultDriver.remove(...args),
  getFilePath: (...args) => defaultDriver.getFilePath(...args),
  getStorageDriver
};
