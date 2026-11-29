import { FirebaseAuthTypes } from '@react-native-firebase/auth';
import React from 'react';

interface ArkhamCardsAuthContextType {
  user?: FirebaseAuthTypes.User;
  userId?: string;
  loading: boolean;

  arkhamDb: boolean;
  arkhamDbUser: number | undefined;

  arkhamBuild: boolean;
  arkhamBuildUser: string | undefined;
}

export const ArkhamCardsAuthContext = React.createContext<ArkhamCardsAuthContextType>({ loading: true, arkhamDb: false, arkhamDbUser: undefined, arkhamBuild: false, arkhamBuildUser: undefined });

export default ArkhamCardsAuthContext;
