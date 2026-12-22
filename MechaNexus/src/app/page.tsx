import Link from "next/link";
import { Suspense } from "react";
import Loading from "@/components/Loading";
import { io } from "next/cache";
import { ArrowRight, CalendarDays, ChevronRight, GraduationCap, Layers, School, Users } from "lucide-react";
import { getDirectory, type ClassGroup } from "@/lib/directory";
import { AppShell } from "@/components/AppShell";
import { Campus } from "@/components/Brand";

export default function HomePage() {
  return <Suspense fallback={<Loading />}><Overview /></Suspense>;
}

async function Overview() {
  await io();
  const { staff, groups } = await getDirectory();
  const departments = [...new Set(groups.map(c => c.department))];
  const date = new Intl.DateTimeFormat("en-IN", {
    dateStyle: "full", timeZone: "Asia/Kolkata",
  }).format(new Date());
  const totals = [
    { title: "Assigned classes", value: groups.length, icon: School },
    { title: "Wards", value: groups.reduce((sum, c) => sum + c.wards.length, 0), icon: Layers },
    { title: "Students", value: groups.reduce((sum, c) => sum + c.count, 0), icon: GraduationCap },
  ];

  return (
    <AppShell staff={staff}>
      <section className="welcome">
        <Campus />
        <div>
          <p className="date"><CalendarDays size={16} />{date}</p>
          <h1>Welcome back, {staff.name}</h1>
          <p>{departments.length === 1 ? departments[0] : "Daily Challenge Tracker"}</p>
        </div>
      </section>
      <div className="totals">
        {totals.map(({ title, value, icon: Icon }) => (
          <div className="panel stat" key={title}>
            <span><Icon size={26} /></span>
            <div>{title}<strong>{value}</strong></div>
          </div>
        ))}
      </div>
      <div className="section-title">
        <h2>Your classes</h2>
        {groups.length > 0 && (
          <Link href="/roster" className="link">View roster<ArrowRight size={17} /></Link>
        )}
      </div>
      {groups.length === 0 ? (
        <div className="panel empty">
          <School size={32} />
          <h3>No classes assigned</h3>
          <p>Ask your administrator to assign a class to your account.</p>
        </div>
      ) : (
        <div className="classes">
          {groups.map(group => <ClassCard key={group.id} group={group} />)}
        </div>
      )}
    </AppShell>
  );
}

function ClassCard({ group }: { group: ClassGroup }) {
  const href = `/roster?class=${group.id}`;
  return (
    <section className="panel class-card">
      <div className="class-heading">
        <div>
          <h3><Link href={href}>Class {group.name}</Link></h3>
          <p>{group.code} · Batch {group.batch} · Year {group.year}</p>
        </div>
        <Link href={href} className="class-total">
          <Users size={16} />{group.count} {group.count === 1 ? "student" : "students"}
        </Link>
      </div>
      <div className="distribution" aria-hidden="true">
        {group.wards.map(w => <span key={w.id} style={{ flexGrow: w.count }} />)}
      </div>
      {!group.wards.length && <p>No wards assigned</p>}
      {group.wards.map(ward => (
        <Link className="ward" key={ward.id} href={`${href}&ward=${ward.id}`}>
          <span className="dot" />
          {ward.name}
          {ward.own && <span className="yours">Your ward</span>}
          <span className="count">{ward.count} {ward.count === 1 ? "student" : "students"}</span>
          <ChevronRight size={17} />
        </Link>
      ))}
    </section>
  );
}
