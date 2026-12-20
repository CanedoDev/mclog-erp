import React, { useEffect, useState } from 'react';
import { authApi } from '../services/api';
import { ShieldCheck, Lock, User, AlertCircle } from 'lucide-react';

export default function LoginPage({ onLoginSuccess }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [databaseReady, setDatabaseReady] = useState(null);

  const checkConnection = async () => {
    setDatabaseReady(null);
    try {
      const status = await authApi.health();
      setDatabaseReady(status.database?.ready === true);
    } catch {
      setDatabaseReady(false);
    }
  };

  useEffect(() => {
    checkConnection();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      await authApi.getCsrf();
      const data = await authApi.login({ username, password });
      onLoginSuccess(data.user);
    } catch (err) {
      setError(err.message || 'Falha no login. Verifique as credenciais.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#fbfbfd] flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md">
        {/* Brand Header (Cake Equity Style) */}
        <div className="text-center mb-7">
          <div className="text-3xl font-black tracking-tight text-[#191b23] mb-3 select-none">
            MCLog<span className="text-[#5b3df5]">.</span>
          </div>
          <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#efeaff] border border-[#dcd2ff] text-[11px] font-bold text-[#5b3df5] mb-2">
            <ShieldCheck size={12} />
            <span>Demonstração local</span>
          </div>
          <h1 className="text-xl font-extrabold text-[#191b23] tracking-tight">MCLog ERP</h1>
          <p className="text-xs text-[#6e7485] mt-1">
            Consultoria Logística, Frota Própria, Mapa de Rotas
          </p>
        </div>

        {/* Card */}
        <div className="bg-white rounded-2xl border border-[#efeff4] p-8 shadow-[0_8px_30px_rgba(25,27,35,0.06)]">
          {databaseReady !== true && (
            <div role="status" className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
              <p>
                {databaseReady === null
                  ? 'Verificando conexão com o banco...'
                  : 'Banco indisponível no momento. Tente novamente em instantes.'}
              </p>
              {databaseReady === false && (
                <button type="button" className="mt-3 underline font-semibold" onClick={checkConnection}>
                  Verificar conexão novamente
                </button>
              )}
            </div>
          )}

          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2.5">
              <AlertCircle size={16} className="shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-username" className="block text-xs font-bold text-[#191b23] mb-1.5">
                Usuário ou E-mail
              </label>
              <div className="relative">
                <User size={16} className="absolute left-3.5 top-3 text-[#6e7485]" />
                <input
                  id="login-username"
                  autoComplete="username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  placeholder="Digite seu usuário"
                  className="input-field pl-10"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-bold text-[#191b23] mb-1.5">
                Senha de Acesso
              </label>
              <div className="relative">
                <Lock size={16} className="absolute left-3.5 top-3 text-[#6e7485]" />
                <input
                  type="password"
                  id="login-password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  placeholder="••••••••"
                  className="input-field pl-10"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || databaseReady !== true}
              className="btn-primary w-full py-3 mt-2 font-semibold text-sm"
            >
              {loading ? 'Autenticando...' : 'Entrar no Painel'}
            </button>
          </form>

        </div>
      </div>
    </div>
  );
}
