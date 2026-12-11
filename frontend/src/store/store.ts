import { configureStore } from '@reduxjs/toolkit';
import { setupListeners } from '@reduxjs/toolkit/query';
import { fantasyApi } from './api/fantasyApi';

const DEV_CHECK_MS = 500;

export const store = configureStore({
  reducer: {
    [fantasyApi.reducerPath]: fantasyApi.reducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      ...(import.meta.env.DEV
        ? {
            serializableCheck: { warnAfter: DEV_CHECK_MS },
            immutableCheck: { warnAfter: DEV_CHECK_MS },
          }
        : {}),
    }).concat(fantasyApi.middleware),
});

// Lets queries that opt in (refetchOnFocus / refetchOnReconnect) refetch when
// the app comes back to the foreground: a phone that kept the Today page open
// overnight shows the night that finished meanwhile without a restart.
setupListeners(store.dispatch);

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;