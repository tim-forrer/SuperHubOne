import {NativeModules} from 'react-native';
import {loadConfig, loadProfile} from '../src/config';

jest.mock('react-native', () => ({
  Dimensions: {get: () => ({width: 700, height: 900})},
  NativeModules: {
    DashboardNative: {
      getDeviceTag: jest.fn().mockResolvedValue({serial: 'TEST1234'}),
      readTextFile: jest.fn(),
    },
  },
}));

const {readTextFile} = NativeModules.DashboardNative;
const settingsDir = '/storage/emulated/0/MyStyle/Plugins/SuperHubOne';

beforeEach(() => {
  readTextFile.mockReset();
});

test('loads older device settings with last-page previews by default', async () => {
  readTextFile.mockResolvedValueOnce(JSON.stringify({
    home: {look: 'pencil', recent: 3},
  }));

  const config = await loadConfig();

  expect(readTextFile).toHaveBeenCalledWith(settingsDir + '/config.Nomad-1234.json');
  expect(config.home).toMatchObject({look: 'pencil', recent: 3, preferNoteCover: false});
});

test('restores an older saved profile with last-page previews by default', async () => {
  const shelves = ['starred', 'notes', 'docs'];
  readTextFile.mockResolvedValueOnce(JSON.stringify({
    profiles: {Work: {home: {look: 'orbit', shelves}}},
  }));

  const profile = await loadProfile('Work');

  expect(readTextFile).toHaveBeenCalledWith(settingsDir + '/profiles.json');
  expect(profile).toMatchObject({home: {look: 'orbit', shelves, preferNoteCover: false}});
});
