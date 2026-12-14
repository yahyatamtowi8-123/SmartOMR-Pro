import React from 'react';
import { AlertTriangle, RefreshCw, ShieldCheck } from 'lucide-react';

interface ErrorBoundaryProps {
  moduleName?: string;
  onSafeRecover?: () => void;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Terjadi kesalahan internal pada modul.',
    };
  }

  handleReloadModule = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  handleSafeRecover = () => {
    if (this.props.onSafeRecover) {
      this.props.onSafeRecover();
    }
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="mx-auto my-8 max-w-xl rounded-xl border border-rose-200 bg-white p-8 shadow-sm"
        >
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-bold text-slate-900">
                Gangguan pada Modul {this.props.moduleName || 'Aplikasi'}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                Sistem mendeteksi kendala tak terduga saat memproses tampilan ini. Data utama Anda tetap aman tersimpan.
              </p>
              <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 font-mono text-xs text-slate-600">
                {this.state.errorMessage}
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={this.handleReloadModule}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
                >
                  <RefreshCw className="h-4 w-4" />
                  Muat Ulang Modul
                </button>
                {this.props.onSafeRecover && (
                  <button
                    type="button"
                    onClick={this.handleSafeRecover}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    Pulihkan Data Aman
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
