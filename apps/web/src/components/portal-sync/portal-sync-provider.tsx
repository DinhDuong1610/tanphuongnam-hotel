'use client';

import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import type { PortalSyncStatus } from '@tpn/contracts';
import { toast } from '@tpn/ui';
import { invalidateAfterPortalSync, usePortalSyncStatus } from '@/lib/api';
import { kbttBridge } from '@/lib/kbtt-bridge';
import {
  PortalSyncController,
  type PortalSyncControllerSnapshot,
  type PortalSyncOutcome,
} from '@/lib/portal-sync-engine';

export interface PortalSyncContextValue {
  controller: PortalSyncController;
  snapshot: PortalSyncControllerSnapshot;
  status: PortalSyncStatus | undefined;
  isStatusLoading: boolean;
  isStatusError: boolean;
  refetchStatus: () => void;
  recheckConnection: () => Promise<boolean>;
  runManualSync: () => Promise<PortalSyncOutcome>;
  cancelSync: () => void;
  openPortalLogin: () => Promise<boolean>;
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

  return React.useCallback(
    (event: Parameters<NonNullable<ConstructorParameters<typeof PortalSyncController>[0]['onNotifyToast']>>[0]) => {
      const tr = tRef.current;
      if (event.outcome === 'SUCCESS' && event.trigger === 'MANUAL' && event.stats) {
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
      } else if (event.outcome === 'NOT_LOGGED_IN') {
        toast({
          title: tr('notLoggedInTitle'),
          description: tr('notLoggedInDesc'),
          variant: 'warning',
        });
      } else if (event.outcome === 'FAILED') {
        toast({
          title: tr('failedTitle'),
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
    },
    [],
  );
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

  React.useEffect(() => {
    if (enabled && statusQuery.data) {
      activeController.configureAutoSchedule(statusQuery.data);
    }
  }, [enabled, statusQuery.data, activeController]);

  const value = React.useMemo<PortalSyncContextValue>(
    () => ({
      controller: activeController,
      snapshot,
      status: statusQuery.data,
      isStatusLoading: statusQuery.isPending,
      isStatusError: statusQuery.isError,
      refetchStatus: () => {
        void statusQuery.refetch();
      },
      recheckConnection: () => activeController.recheckConnection(),
      runManualSync: () => activeController.runSync('MANUAL'),
      cancelSync: () => activeController.cancelSync(),
      openPortalLogin: () => activeController.openPortalLogin(),
    }),
    [activeController, snapshot, statusQuery],
  );

  return <PortalSyncContext.Provider value={value}>{children}</PortalSyncContext.Provider>;
}
