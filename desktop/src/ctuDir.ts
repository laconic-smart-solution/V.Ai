// Where "On this computer" chats live: .ctu in the user's home folder, laid out like Claude's .claude.
import path from 'node:path';
import { app } from 'electron';

/** Tests set LACONIC_USER_DATA, and then nothing in the real home folder is touched. */
export const ctuDir = (): string => path.join(process.env.LACONIC_USER_DATA || app.getPath('home'), '.ctu');

/** Folders of the app itself, which neither Claude nor a shared folder may open. */
export const appFolders = (): string[] => [app.getPath('userData'), ctuDir()];
