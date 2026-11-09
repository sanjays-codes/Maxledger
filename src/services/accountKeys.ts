/**
 * Every key MaxLedger stores on the device for one signed-in account.
 * Kept in one place so "Delete account" cannot miss any of them.
 */
export function localKeysForUser(uid: string): string[] {
  return [
    `maxledger_data_v1_${uid}`,
    `maxledger_last_backup_v1_${uid}`,
    `maxledger_backup_snooze_v1_${uid}`,
    `maxledger_welcomed_${uid}`,
  ];
}
