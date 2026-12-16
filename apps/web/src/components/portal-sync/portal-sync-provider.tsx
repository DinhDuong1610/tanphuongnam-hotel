'use client';

import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import type { OneHotelSyncStatus, PortalSyncStatus } from '@tpn/contracts';
import { toast } from '@tpn/ui';
import {
  invalidateAfterPortalSync,
  useOneHotelSyncStatus,
  usePortalSyncStatus,
} from '@/lib/api';
import { kbttBridge } from '@/lib/kbtt-bridge';
import {
  type DataSyncOutcome,
  PortalSyncController,
  type PortalSyncControllerSnapshot,
  type PortalSyncNotifyEvent,
} from '@/lib/portal-sync-engine';

export interface PortalSyncContextValue {
  controller: PortalSyncController;
  snapshot: PortalSyncControllerSnapshot;
  status: PortalSyncStatus | undefined;
  ohStatus: OneHotelSyncStatus | undefined;
  isStatusLoading: boolean;
  isStatusError: boolean;
  isOhStatusLoading: boolean;
  isOhStatusError: boolean;
  refetchStatus: () => void;
  recheckConnection: () => Promise<boolean>;
  runManualSync: () => Promise<DataSyncOutcome>;
  cancelSync: () => void;
  openPortalLogin: () => Promise<boolean>;
  openOneHotelLogin: () => Promise<boolean>;
}

const PortalSyncContext = React.createContext<PortalSyncContextValue | null>(null);

export function useOptionalPortalSync(): PortalSyncContextValue | null {
  return React.useContext(PortalSyncContext);
}

export function usePortalSyncToastHandler() {
  const t = useTranslations('portalSync.toasts');
  const tRef = React.useRef(t);

  React.useEffect(() => {
    tRef.current = t;
  }, [t]);

  return React.useCallback((event: PortalSyncNotifyEvent) => {
    const tr = tRef.current;
    if (event.outcome === 'SUCCESS' && event.trigger === 'MANUAL') {
      if (event.stats && event.ohStats) {
        toast({
          title: tr('manualSuccessTitle'),
          description: tr('manualBothSuccessDesc', {
            kbttCreated: event.stats.created,
            kbttUpdated: event.stats.updated,
            ohCreated: event.ohStats.created,
            ohUpdated: event.ohStats.updated,
            ohCancelled: event.ohStats.cancelled,
            ohSkipped: event.ohStats.skipped,
          }),
          variant: 'success',
        });
      } else if (event.stats) {
        toast({
          title: tr('manualSuccessTitle'),
          description: tr('manualSuccessDesc', {
            received: event.stats.received,
            created: event.stats.created,
            updated: event.stats.updated,
            skipped: event.stats.skipped,
          }),
          variant: 'success',
        });
      }
    } else if (event.outcome === 'NOT_LOGGED_IN') {
      const kbttNotLogged = event.kbttOutcome?.outcome === 'NOT_LOGGED_IN';
      const ohNotLogged = event.ohOutcome?.outcome === 'NOT_LOGGED_IN';
      if (kbttNotLogged && ohNotLogged) {
        toast({
          title: tr('bothNotLoggedInTitle'),
          description: tr('bothNotLoggedInDesc'),
          variant: 'warning',
        });
      } else if (ohNotLogged && !kbttNotLogged) {
        toast({
          title: tr('ohNotLoggedInTitle'),
          description: tr('ohNotLoggedInDesc'),
          variant: 'warning',
        });
      } else {
        toast({
          title: tr('notLoggedInTitle'),
          description: tr('notLoggedInDesc'),
          variant: 'warning',
        });
      }
    } else if (event.outcome === 'FAILED') {
      const onlyOhFailed =
        event.ohOutcome?.outcome === 'FAILED' && event.kbttOutcome?.outcome !== 'FAILED';
      toast({
        title: onlyOhFailed ? tr('ohFailedTitle') : tr('failedTitle'),
        description: event.message,
        variant: 'danger',
      });
    } else if (event.outcome === 'NO_EXTENSION' && event.trigger === 'MANUAL') {
      toast({
        title: tr('noExtensionTitle'),
        description: tr('noExtensionDesc'),
        variant: 'warning',
      });
    } else if (event.outcome === 'LOCKED' && event.trigger === 'MANUAL') {
      toast({
        title: tr('alreadyRunningTitle'),
        variant: 'info',
      });
    } else if (event.outcome === 'CANCELLED' && event.trigger === 'MANUAL') {
      toast({
        title: tr('cancelledTitle'),
        variant: 'default',
      });
    }
  }, []);
}

export function PortalSyncProvider({
  enabled = true,
  controller: externalController,
  children,
}: {
  enabled?: boolean;
  controller?: PortalSyncController;
  children: React.ReactNode;
}) {
  const queryClient = useQueryClient();
  const handleNotifyToast = usePortalSyncToastHandler();

  const [internalController] = React.useState(() =>
    externalController
      ? null
      : new PortalSyncController({
          bridge: kbttBridge,
          onSuccessInvalidate: () => invalidateAfterPortalSync(queryClient),
          onNotifyToast: handleNotifyToast,
        }),
  );

  const activeController = externalController ?? internalController!;

  React.useEffect(() => {
    activeController.start();
    return () => {
      activeController.stop();
    };
  }, [activeController]);

  const snapshot = React.useSyncExternalStore(
    activeController.subscribe,
    activeController.getSnapshot,
    activeController.getSnapshot,
  );

  const statusQuery = usePortalSyncStatus({ enabled });
  const ohStatusQuery = useOneHotelSyncStatus({ enabled });

  React.useEffect(() => {
    if (enabled && statusQuery.data && !ohStatusQuery.isPending) {
      activeController.configureAutoSchedule(statusQuery.data, ohStatusQuery.data ?? null);
    }
  }, [
    enabled,
    statusQuery.data,
    ohStatusQuery.data,
    ohStatusQuery.isPending,
    activeController,
  ]);

  const value = React.useMemo<PortalSyncContextValue>(
    () => ({
      controller: activeController,
      snapshot,
      status: statusQuery.data,
      ohStatus: ohStatusQuery.data,
      isStatusLoading: statusQuery.isPending,
      isStatusError: statusQuery.isError,
      isOhStatusLoading: ohStatusQuery.isPending,
      isOhStatusError: ohStatusQuery.isError,
      refetchStatus: () => {
        void statusQuery.refetch();
        void ohStatusQuery.refetch();
      },
      recheckConnection: () => activeController.recheckConnection(),
      runManualSync: () => activeController.runSync('MANUAL'),
      cancelSync: () => activeController.cancelSync(),
      openPortalLogin: () => activeController.openPortalLogin(),
      openOneHotelLogin: () => activeController.openOneHotelLogin(),
    }),
    [activeController, snapshot, statusQuery, ohStatusQuery],
  );

  return <PortalSyncContext.Provider value={value}>{children}</PortalSyncContext.Provider>;
}
