"use client";

import { useState } from "react";
import {
  MP_ALL_ROLES,
  MP_CLASSIC_ROLES,
  MP_HUMAN_ROLES,
  MP_KILLER_ROLES,
  MP_NEUTRAL_ROLES,
  MP_ROLE_INFO,
  MpFaction,
  MpRole,
  computeBalancedComposition,
} from "@/lib/multiplayer/roles";

interface MultiplayerRolePickerProps {
  totalPlayers: number;
  enabledRoles: MpRole[];
  onChangeEnabledRoles: (roles: MpRole[]) => void;
  targetKillers: number | null;
  onChangeTargetKillers: (val: number | null) => void;
  targetNeutrals: number | null;
  onChangeTargetNeutrals: (val: number | null) => void;
  disabled?: boolean;
  compact?: boolean;
}

const FACTION_META: Record<
  MpFaction,
  { label: string; color: string; bg: string; border: string; roles: MpRole[] }
> = {
  Human: {
    label: "Human",
    color: "#86efac",
    bg: "rgba(34,197,94,0.13)",
    border: "rgba(34,197,94,0.45)",
    roles: MP_HUMAN_ROLES,
  },
  Killer: {
    label: "Killer",
    color: "#fda4af",
    bg: "rgba(230,57,70,0.16)",
    border: "rgba(230,57,70,0.45)",
    roles: MP_KILLER_ROLES,
  },
  Neutral: {
    label: "Netral",
    color: "#d8b4fe",
    bg: "rgba(168,85,247,0.16)",
    border: "rgba(168,85,247,0.45)",
    roles: MP_NEUTRAL_ROLES,
  },
};

export function MultiplayerRolePicker({
  totalPlayers,
  enabledRoles,
  onChangeEnabledRoles,
  targetKillers,
  onChangeTargetKillers,
  targetNeutrals,
  onChangeTargetNeutrals,
  disabled = false,
  compact = false,
}: MultiplayerRolePickerProps) {
  const [search, setSearch] = useState("");
  const safeTotal = Math.max(3, totalPlayers);
  const comp = computeBalancedComposition(safeTotal, enabledRoles, targetKillers, targetNeutrals);
  const maxKillers = Math.max(1, Math.floor((safeTotal - 1) / 2));
  const neutralEnabledCount = enabledRoles.filter((r) => MP_ROLE_INFO[r].faction === "Neutral").length;
  const maxNeutrals = Math.min(neutralEnabledCount, Math.max(0, safeTotal - comp.killers - 1));

  function toggleRole(role: MpRole) {
    if (disabled) return;
    const isOn = enabledRoles.includes(role);
    if (isOn) {
      const next = enabledRoles.filter((r) => r !== role);
      const faction = MP_ROLE_INFO[role].faction;
      // Enforce at least 1 Human & 1 Killer enabled
      if (faction === "Human" && !next.some((r) => MP_ROLE_INFO[r].faction === "Human")) return;
      if (faction === "Killer" && !next.some((r) => MP_ROLE_INFO[r].faction === "Killer")) return;
      onChangeEnabledRoles(next);
    } else {
      onChangeEnabledRoles([...enabledRoles, role]);
    }
  }

  function setFactionAll(faction: MpFaction, on: boolean) {
    if (disabled) return;
    const group = FACTION_META[faction].roles;
    if (on) {
      const next = Array.from(new Set([...enabledRoles, ...group]));
      onChangeEnabledRoles(next);
    } else {
      const others = enabledRoles.filter((r) => MP_ROLE_INFO[r].faction !== faction);
      if (faction === "Human") {
        onChangeEnabledRoles([...others, "Warga"]);
      } else if (faction === "Killer") {
        onChangeEnabledRoles([...others, "Killer"]);
      } else {
        onChangeEnabledRoles(others);
      }
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: compact ? "0.65rem" : "0.85rem" }}>
      {/* Live balanced composition preview */}
      <div
        className="wk-feature-card"
        style={{
          padding: "0.7rem 0.85rem",
          borderColor: "rgba(224,179,65,0.45)",
          display: "flex",
          flexDirection: "column",
          gap: "0.45rem",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.4rem" }}>
          <strong style={{ fontSize: "0.8rem", color: "var(--gold-bright)" }}>
            ⚖️ Komposisi Seimbang ({safeTotal} Pemain)
          </strong>
          <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
            <span className="wk-badge" style={{ color: "#86efac", fontSize: "0.7rem" }}>
              Human: {comp.humans}
            </span>
            <span className="wk-badge" style={{ color: "#fda4af", fontSize: "0.7rem" }}>
              Killer: {comp.killers}
            </span>
            <span className="wk-badge" style={{ color: "#d8b4fe", fontSize: "0.7rem" }}>
              Netral: {comp.neutrals}
            </span>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
          <label style={{ fontSize: "0.72rem", color: "var(--muted)", display: "flex", flexDirection: "column", gap: "0.2rem" }}>
            Jumlah Killer
            <select
              className="wk-input"
              disabled={disabled}
              value={targetKillers === null ? "AUTO" : String(targetKillers)}
              onChange={(e) => onChangeTargetKillers(e.target.value === "AUTO" ? null : Number(e.target.value))}
              style={{ padding: "0.3rem 0.45rem", fontSize: "0.76rem" }}
            >
              <option value="AUTO">Otomatis ({comp.killers})</option>
              {Array.from({ length: maxKillers }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n} Killer
                </option>
              ))}
            </select>
          </label>
          <label style={{ fontSize: "0.72rem", color: "var(--muted)", display: "flex", flexDirection: "column", gap: "0.2rem" }}>
            Jumlah Netral
            <select
              className="wk-input"
              disabled={disabled || neutralEnabledCount === 0}
              value={targetNeutrals === null ? "AUTO" : String(Math.min(targetNeutrals, maxNeutrals))}
              onChange={(e) => onChangeTargetNeutrals(e.target.value === "AUTO" ? null : Number(e.target.value))}
              style={{ padding: "0.3rem 0.45rem", fontSize: "0.76rem" }}
            >
              <option value="AUTO">Otomatis ({comp.neutrals})</option>
              {Array.from({ length: maxNeutrals + 1 }, (_, i) => i).map((n) => (
                <option key={n} value={n}>
                  {n} Netral
                </option>
              ))}
            </select>
          </label>
        </div>
        <div style={{ fontSize: "0.7rem", color: "var(--muted)" }}>
          Peran yang dicentang diacak dan disesuaikan otomatis dengan kapasitas {safeTotal} pemain saat game dimulai.
        </div>
      </div>

      {/* Quick preset actions + search filter for 66 roles */}
      <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", alignItems: "center" }}>
        <button
          type="button"
          className="wk-btn wk-btn-outline wk-btn-sm"
          style={{ padding: "0.22rem 0.55rem", fontSize: "0.7rem" }}
          disabled={disabled}
          onClick={() => {
            onChangeEnabledRoles([...MP_ALL_ROLES]);
            onChangeTargetKillers(null);
            onChangeTargetNeutrals(null);
          }}
        >
          ✅ Semua ({MP_ALL_ROLES.length})
        </button>
        <button
          type="button"
          className="wk-btn wk-btn-outline wk-btn-sm"
          style={{ padding: "0.22rem 0.55rem", fontSize: "0.7rem" }}
          disabled={disabled}
          onClick={() => {
            onChangeEnabledRoles([...MP_CLASSIC_ROLES]);
            onChangeTargetKillers(null);
            onChangeTargetNeutrals(null);
          }}
        >
          ⭐ Klasik (8)
        </button>
        <input
          type="text"
          className="wk-input"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="🔍 Cari peran..."
          style={{ flex: "1 1 130px", minWidth: 110, padding: "0.22rem 0.5rem", fontSize: "0.72rem" }}
        />
        <span style={{ fontSize: "0.72rem", color: "var(--muted)", marginLeft: "auto" }}>
          Aktif: <strong style={{ color: "var(--gold-bright)" }}>{enabledRoles.length}</strong>/{MP_ALL_ROLES.length}
        </span>
      </div>

      {/* Role toggle groups per faction */}
      {(["Human", "Killer", "Neutral"] as MpFaction[]).map((faction) => {
        const meta = FACTION_META[faction];
        const q = search.trim().toLowerCase();
        const visibleRoles = q
          ? meta.roles.filter((r) => r.toLowerCase().includes(q) || MP_ROLE_INFO[r].summary.toLowerCase().includes(q))
          : meta.roles;
        const activeCount = meta.roles.filter((r) => enabledRoles.includes(r)).length;
        if (q && visibleRoles.length === 0) return null;
        return (
          <div
            key={faction}
            style={{
              padding: "0.6rem 0.7rem",
              borderRadius: 10,
              background: "rgba(11,13,19,0.55)",
              border: `1px solid ${meta.border}`,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.45rem", gap: "0.4rem" }}>
              <strong style={{ fontSize: "0.78rem", color: meta.color }}>
                Fraksi {meta.label} ({activeCount}/{meta.roles.length})
              </strong>
              <div style={{ display: "flex", gap: "0.3rem" }}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => setFactionAll(faction, true)}
                  style={{
                    background: "transparent",
                    border: "1px solid rgba(255,255,255,0.16)",
                    color: "#e2e8f0",
                    borderRadius: 6,
                    fontSize: "0.64rem",
                    padding: "0.14rem 0.4rem",
                    cursor: disabled ? "default" : "pointer",
                  }}
                >
                  Semua
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => setFactionAll(faction, false)}
                  style={{
                    background: "transparent",
                    border: "1px solid rgba(255,255,255,0.16)",
                    color: "#cbd5e1",
                    borderRadius: 6,
                    fontSize: "0.64rem",
                    padding: "0.14rem 0.4rem",
                    cursor: disabled ? "default" : "pointer",
                  }}
                >
                  {faction === "Neutral" ? "Kosongkan" : "Minimal"}
                </button>
              </div>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.35rem", maxHeight: compact ? 150 : 210, overflowY: "auto" }}>
              {visibleRoles.map((role) => {
                const info = MP_ROLE_INFO[role];
                const checked = enabledRoles.includes(role);
                return (
                  <button
                    key={role}
                    type="button"
                    disabled={disabled}
                    onClick={() => toggleRole(role)}
                    title={info.summary}
                    style={{
                      padding: "0.26rem 0.55rem",
                      borderRadius: 999,
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      cursor: disabled ? "default" : "pointer",
                      background: checked ? meta.bg : "rgba(30,36,52,0.45)",
                      color: checked ? meta.color : "#64748b",
                      border: checked ? `1px solid ${meta.border}` : "1px solid rgba(255,255,255,0.08)",
                      opacity: checked ? 1 : 0.65,
                      transition: "all 0.12s ease",
                    }}
                  >
                    {checked ? "✓ " : "✕ "}
                    {info.icon} {role}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
