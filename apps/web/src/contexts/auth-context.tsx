import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  apiRequest,
  bootstrapSessionOnce,
  clearSessionMemory,
  onUnauthorized,
  setAccessToken,
} from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';
import type {
  AuthResponse,
  ChangePasswordRequest,
  LoginRequest,
  RegisterRequest,
  UpdateInitialBalanceRequest,
  UpdateProfileRequest,
  UpdateProfileResponse,
  UserDto,
} from '@/types/api';

interface AuthContextValue {
  user: UserDto | null;
  isBootstrapping: boolean;
  isAuthenticated: boolean;
  login: (payload: LoginRequest) => Promise<UserDto>;
  register: (payload: RegisterRequest) => Promise<UserDto>;
  logout: () => Promise<void>;
  updateProfile: (payload: UpdateProfileRequest) => Promise<UserDto>;
  changePassword: (payload: ChangePasswordRequest) => Promise<UserDto>;
  updateInitialBalance: (payload: UpdateInitialBalanceRequest) => Promise<UserDto>;
  clearLocalSession: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<UserDto | null>(null);
  const [isBootstrapping, setIsBootstrapping] = useState(true);

  useEffect(() => {
    let active = true;

    void bootstrapSessionOnce()
      .then((res) => {
        if (!active) return;
        if (res?.user && res.accessToken) {
          setAccessToken(res.accessToken);
          setUser(res.user);
        } else {
          setUser(null);
        }
      })
      .finally(() => {
        if (active) {
          setIsBootstrapping(false);
        }
      });

    const unsubscribe = onUnauthorized(() => {
      setUser(null);
      queryClient.clear();
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [queryClient]);

  const login = useCallback(
    async (payload: LoginRequest): Promise<UserDto> => {
      const response = await apiRequest<AuthResponse>('/auth/login', {
        method: 'POST',
        body: payload,
        skipAuth: true,
        includeCredentials: true,
      });

      setAccessToken(response.accessToken);
      setUser(response.user);
      queryClient.clear();
      return response.user;
    },
    [queryClient],
  );

  const register = useCallback(
    async (payload: RegisterRequest): Promise<UserDto> => {
      const response = await apiRequest<AuthResponse>('/auth/register', {
        method: 'POST',
        body: payload,
        skipAuth: true,
        includeCredentials: true,
      });

      setAccessToken(response.accessToken);
      setUser(response.user);
      queryClient.clear();
      return response.user;
    },
    [queryClient],
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await apiRequest<void>('/auth/logout', {
        method: 'POST',
        skipAuth: true,
        includeCredentials: true,
      });
    } catch {
      // Mesmo em falha de rede, encerra sessão em memória
    } finally {
      clearSessionMemory();
      setUser(null);
      queryClient.clear();
    }
  }, [queryClient]);

  const updateProfile = useCallback(
    async (payload: UpdateProfileRequest): Promise<UserDto> => {
      const response = await apiRequest<UpdateProfileResponse>('/auth/me', {
        method: 'PATCH',
        body: payload,
      });
      setUser(response.user);
      return response.user;
    },
    [],
  );

  const changePassword = useCallback(
    async (payload: ChangePasswordRequest): Promise<UserDto> => {
      const response = await apiRequest<AuthResponse>('/auth/change-password', {
        method: 'POST',
        body: payload,
        includeCredentials: true,
      });
      setAccessToken(response.accessToken);
      setUser(response.user);
      return response.user;
    },
    [],
  );

  const updateInitialBalance = useCallback(
    async (payload: UpdateInitialBalanceRequest): Promise<UserDto> => {
      const response = await apiRequest<UpdateProfileResponse>(
        '/auth/me/initial-balance',
        {
          method: 'PUT',
          body: payload,
        },
      );
      setUser(response.user);
      await queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
      return response.user;
    },
    [queryClient],
  );

  const clearLocalSession = useCallback(() => {
    clearSessionMemory();
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  const value = useMemo(
    () => ({
      user,
      isBootstrapping,
      isAuthenticated: Boolean(user),
      login,
      register,
      logout,
      updateProfile,
      changePassword,
      updateInitialBalance,
      clearLocalSession,
    }),
    [
      user,
      isBootstrapping,
      login,
      register,
      logout,
      updateProfile,
      changePassword,
      updateInitialBalance,
      clearLocalSession,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser usado dentro de AuthProvider.');
  }
  return ctx;
}
