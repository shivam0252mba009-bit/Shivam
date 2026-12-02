import React, { useState } from 'react';
import { Lock, RefreshCw, ShieldCheck, Unlock } from 'lucide-react';
import { USER_ROLES, useFico } from '../context/FicoContext.tsx';

const ROLE_CAPABILITIES: Record<string, string> = {
  'Finance Manager': 'Full administrative access across GL, AP, AR, Cost Centres, COA, Period Close, and Financial Statements.',
  Accountant: 'General Ledger journal postings (FB50), document reversals, Chart of Accounts maintenance, and Financial Reports.',
  'Accounts Payable Executive': 'Vendor master inspection, AP Vendor Invoice posting (FB60), and Outgoing Payment clearing (F-53).',
  'Accounts Receivable Executive': 'Customer master inspection, AR Customer Invoice issuance (FB70), and Incoming Receipt clearing (F-28).',
  'Management Accountant': 'Cost Centre budget maintenance, variance analysis (CO-OM-CCA), and executive profitability reporting.',
};

export const SettingsPage: React.FC = () => {
  const { state, activeRole, setActiveRole, updateSettings, resetDemoData } = useFico();
  const [confirmReset, setConfirmReset] = useState(false);
  const [saving, setSaving] = useState(false);

  if (!state) return null;
  const { settings } = state;

  const togglePeriod = async (periodNumber: number) => {
    setSaving(true);
    const updatedPeriods = settings.periods.map((p) =>
      p.periodNumber === periodNumber ? { ...p, isOpen: !p.isOpen } : p
    );
    await updateSettings({ periods: updatedPeriods });
    setSaving(false);
  };

  const toggleRoleEnforcement = async () => {
    setSaving(true);
    await updateSettings({ enforceRolePermissions: !settings.enforceRolePermissions });
    setSaving(false);
  };

  const handleReset = async () => {
    setSaving(true);
    await resetDemoData();
    setSaving(false);
    setConfirmReset(false);
  };

  return (
    <div className="space-y-5 max-w-5xl">
      {/* Enterprise Organizational Structure */}
      <div className="sap-tile p-5 sm:p-6">
        <h2 className="font-display font-semibold text-base text-[#1D2D3E]">
          Enterprise Organizational Structure (OBY6 · Company Code {settings.companyCode})
        </h2>
        <p className="text-xs text-[#556B82] mt-1">
          Core IMG configuration parameters governing the centralized Orane Enterprises accounting engine.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 mt-4 text-xs">
          <div className="p-3.5 bg-[#F7F9FB] border border-[#D9E0E6] rounded">
            <div className="text-[#556B82]">Company Legal Entity</div>
            <div className="font-semibold text-[#1D2D3E] mt-1">{settings.companyName}</div>
          </div>
          <div className="p-3.5 bg-[#F7F9FB] border border-[#D9E0E6] rounded">
            <div className="text-[#556B82]">Company Code / Controlling Area</div>
            <div className="font-mono font-semibold text-[#1D2D3E] mt-1">
              {settings.companyCode} / {settings.controllingArea}
            </div>
          </div>
          <div className="p-3.5 bg-[#F7F9FB] border border-[#D9E0E6] rounded">
            <div className="text-[#556B82]">Default Currency &amp; Date Format</div>
            <div className="font-mono font-semibold text-[#1D2D3E] mt-1">
              {settings.currency} ({settings.currencySymbol}) · {settings.dateFormat}
            </div>
          </div>
          <div className="p-3.5 bg-[#F7F9FB] border border-[#D9E0E6] rounded">
            <div className="text-[#556B82]">Accounting Method</div>
            <div className="font-semibold text-[#1D2D3E] mt-1">
              {settings.accountingBasis}-Based Double-Entry
            </div>
          </div>
          <div className="p-3.5 bg-[#F7F9FB] border border-[#D9E0E6] rounded">
            <div className="text-[#556B82]">Fiscal Year Variant</div>
            <div className="font-semibold text-[#1D2D3E] mt-1">{settings.fiscalYearLabel}</div>
          </div>
          <div className="p-3.5 bg-[#F7F9FB] border border-[#D9E0E6] rounded">
            <div className="text-[#556B82]">Registered GSTIN &amp; Location</div>
            <div className="font-mono font-semibold text-[#1D2D3E] mt-1">
              {settings.gstin} · {settings.city}
            </div>
          </div>
        </div>
      </div>

      {/* Role-Based Access Control (RBAC) */}
      <div className="sap-tile p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#D9E0E6]">
          <div>
            <h2 className="font-display font-semibold text-base text-[#1D2D3E] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0A6ED1]" />
              User Roles &amp; Segregation of Duties (PFCG)
            </h2>
            <p className="text-xs text-[#556B82] mt-0.5">
              Switch active persona or enforce strict SAP FICO role-based posting restrictions.
            </p>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={toggleRoleEnforcement}
            className={`px-3.5 py-2 text-xs font-semibold rounded border transition-colors cursor-pointer ${
              settings.enforceRolePermissions
                ? 'bg-[#0A6ED1] text-white border-[#0A6ED1] hover:bg-[#085CAF]'
                : 'bg-white text-[#1D2D3E] border-[#B8C4D0] hover:bg-[#F5F6F7]'
            }`}
          >
            {settings.enforceRolePermissions
              ? 'Strict Role Enforcement: ON'
              : 'Strict Role Enforcement: OFF (Demo Open)'}
          </button>
        </div>

        <div className="divide-y divide-[#EAEEF2] mt-2">
          {USER_ROLES.map((role) => {
            const isCurrent = role === activeRole;
            return (
              <div
                key={role}
                className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="max-w-2xl">
                  <div className="font-semibold text-[#1D2D3E]">{role}</div>
                  <div className="text-[#556B82] mt-0.5">{ROLE_CAPABILITIES[role]}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveRole(role)}
                  className={`px-3 py-1.5 rounded font-semibold transition-colors cursor-pointer ${
                    isCurrent
                      ? 'bg-[#EBF5FF] text-[#0A6ED1] border border-[#0A6ED1]/40'
                      : 'bg-white text-[#1D2D3E] border border-[#B8C4D0] hover:bg-[#F5F6F7]'
                  }`}
                >
                  {isCurrent ? 'Active Role' : 'Switch Role'}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Posting Period Control (OB52) */}
      <div className="sap-tile p-5 sm:p-6">
        <h2 className="font-display font-semibold text-base text-[#1D2D3E]">
          Posting Period Control (OB52 · {settings.fiscalYearLabel})
        </h2>
        <p className="text-xs text-[#556B82] mt-1">
          The accounting engine blocks journal, AP, or AR postings dated inside any Closed fiscal period.
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 mt-4">
          {settings.periods.map((p) => (
            <button
              key={p.periodNumber}
              type="button"
              disabled={saving}
              onClick={() => togglePeriod(p.periodNumber)}
              className={`p-3 rounded border text-left transition-colors cursor-pointer ${
                p.isOpen
                  ? 'bg-white border-[#D9E0E6] hover:border-[#0A6ED1]'
                  : 'bg-[#F7F9FB] border-[#D9E0E6] text-[#556B82]'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-mono font-semibold">
                <span className={p.isOpen ? 'text-[#1D2D3E]' : 'text-[#556B82]'}>{p.label}</span>
                {p.isOpen ? (
                  <Unlock className="w-3.5 h-3.5 text-[#107E3E]" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-[#556B82]" />
                )}
              </div>
              <div
                className={`text-[11px] mt-1 font-semibold ${
                  p.isOpen ? 'text-[#107E3E]' : 'text-[#556B82]'
                }`}
              >
                {p.isOpen ? 'Open for Postings' : 'Closed'}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Academic Notice & Demo Data Reset */}
      <div className="sap-tile p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-xl">
          <h2 className="font-display font-semibold text-sm text-[#1D2D3E]">
            Academic Simulation Disclaimer &amp; Data Reset
          </h2>
          <p className="text-xs text-[#556B82] mt-1 leading-relaxed">
            SAP FICO – Intelligent Financial Management System is an academic simulation built for
            Orane Enterprises. It is inspired by SAP S/4HANA FICO principles and is not an official
            SAP product. All records persist locally on the server across refreshes.
          </p>
        </div>

        <div className="shrink-0">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#BB0000] bg-red-50 border border-red-200 rounded hover:bg-red-100 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Restore Demo Dataset
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-3 py-2 text-xs font-semibold text-[#1D2D3E] border border-[#B8C4D0] rounded cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleReset}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-[#BB0000] hover:bg-red-700 rounded cursor-pointer"
              >
                Confirm Reset
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
