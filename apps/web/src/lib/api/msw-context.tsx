'use client';

import * as React from 'react';

const MswReadyContext = React.createContext(true);

export function MswReadyProvider({
  value,
  children,
}: {
  value: boolean;
  children: React.ReactNode;
}) {
  return <MswReadyContext.Provider value={value}>{children}</MswReadyContext.Provider>;
}

export function useMswReady(): boolean {
  return React.useContext(MswReadyContext);
}
