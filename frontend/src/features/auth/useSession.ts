import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { getAccount, signOut as requestSignOut, type Session } from '../../api/auth';

const tokenKey = 'travel-expenses-session';
const accountKey = ['account'];

export function useSession() {
  const client = useQueryClient();
  const [token, setToken] = useState(() => sessionStorage.getItem(tokenKey));
  const account = useQuery({
    queryKey: accountKey,
    queryFn: token ? () => getAccount(token) : skipToken,
  });
  const signOut = useMutation({
    mutationFn: requestSignOut,
    onSuccess: (_, signedOutToken) => {
      if (sessionStorage.getItem(tokenKey) !== signedOutToken) return;
      client.clear();
      sessionStorage.removeItem(tokenKey);
      setToken(null);
    },
  });

  function onSignIn(session: Session) {
    client.clear();
    client.setQueryData(accountKey, session.account);
    sessionStorage.setItem(tokenKey, session.token);
    setToken(session.token);
  }

  return { token, account, onSignIn, signOut };
}
