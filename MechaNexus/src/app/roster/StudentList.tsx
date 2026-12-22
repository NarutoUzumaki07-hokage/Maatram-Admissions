"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Search, Users, X } from "lucide-react";
import type { ClassGroup } from "@/lib/directory";

interface Student {
  name: string;
  registerNumber: string;
  email: string;
  wardId: number;
  active: boolean;
}

export function StudentList({ groups, rows }: { groups: ClassGroup[]; rows: Student[] }) {
  const params = useSearchParams();
  const [query, setQuery] = useState("");
  const selectedClass = groups.find(c => c.id === Number(params.get("class")));
  const choices = selectedClass ? [selectedClass] : groups;
  const wards = choices.flatMap(c => c.wards.map(w => ({ ...w, group: c })));
  const byId = new Map(wards.map(w => [w.id, w]));
  const selectedWard = byId.get(Number(params.get("ward")));
  const term = query.trim().toLowerCase();
  const matches = rows.filter(row =>
    byId.has(row.wardId) &&
    (!selectedWard || row.wardId === selectedWard.id) &&
    [row.name, row.registerNumber, row.email].some(value => value.toLowerCase().includes(term))
  );

  function changeFilters(classId: string, wardId = "") {
    const next = new URLSearchParams();
    if (classId) next.set("class", classId);
    if (wardId) next.set("ward", wardId);
    window.history.replaceState(null, "", next.size ? `/roster?${next}` : "/roster");
  }

  return (
    <>
      <div className="section-title">
        <h1>Student roster</h1>
        <span className="result-count" role="status">{matches.length} of {rows.length} students</span>
      </div>
      <div className="panel roster">
        <div className="filters">
          <div className="field">
            <Search size={18} />
            <input aria-label="Search students" placeholder="Search by name, register no. or email"
              value={query} onChange={e => setQuery(e.target.value)} />
            {query && <button className="icon-button" aria-label="Clear search" onClick={() => setQuery("")}><X size={17} /></button>}
          </div>
          <select aria-label="Class" value={selectedClass?.id ?? ""} onChange={e => changeFilters(e.target.value)}>
            <option value="">All classes</option>
            {groups.map(c => <option key={c.id} value={c.id}>Class {c.name} · {c.code} {c.batch}</option>)}
          </select>
          <select aria-label="Ward" value={selectedWard?.id ?? ""}
            onChange={e => changeFilters(selectedClass?.id.toString() ?? "", e.target.value)}>
            <option value="">All wards</option>
            {wards.map(w => (
              <option key={w.id} value={w.id}>
                {selectedClass ? "" : `${w.group.code} ${w.group.batch} ${w.group.name} · `}{w.name}{w.own && " (yours)"}
              </option>
            ))}
          </select>
        </div>
        {matches.length === 0 ? (
          <div className="empty">
            <Users size={32} />
            <h3>{rows.length ? "No matching students" : "No students on the roster"}</h3>
            {(query || selectedClass || selectedWard) && (
              <button className="link" onClick={() => { setQuery(""); changeFilters(""); }}>Clear all filters</button>
            )}
          </div>
        ) : (
          <table>
            <thead><tr><th>Student</th><th>Register number</th><th>Class</th><th>Ward</th></tr></thead>
            <tbody>
              {matches.map(row => {
                const ward = byId.get(row.wardId)!;
                return (
                  <tr key={row.registerNumber}>
                    <td>
                      <strong>{row.name}</strong>{!row.active && <small> (Inactive)</small>}
                      <a href={`mailto:${row.email}`}>{row.email}</a>
                    </td>
                    <td>{row.registerNumber}</td>
                    <td>{ward.group.code} {ward.group.batch} · Class {ward.group.name}</td>
                    <td>{ward.name}{ward.own && <span className="yours">Your ward</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
