import { useEffect } from 'react';

import { useAppDispatch } from '@app/store';
import { restoreSignIns } from '@actions';

/**
 * Restores sign-ins on a new Android device and keeps the restore vault in sync
 * (see @lib/restoreCredentials). A no-op on iOS and unsupported devices.
 *
 * Mount once, inside the Redux provider (after rehydration).
 */
export default function useRestoreSignIns(): void {
  const dispatch = useAppDispatch();
  useEffect(() => {
    dispatch(restoreSignIns());
  }, [dispatch]);
}
