"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Home,
  Zap,
  ClipboardList,
  Users,
  CreditCard,
  UserPlus,
  Coins,
  RefreshCw,
  AlertCircle,
  Clock,
  Lock,
  CheckCircle,
  MinusCircle,
  TrendingUp,
  Store,
  Percent,
  X,
  Search,
  Plus,
  ChevronRight,
  ArrowRight,
  ChevronDown,
  Package,
  ShieldCheck,
  Menu
} from "lucide-react";
import { adminData, Account, AdminEvent, Payment, Task } from "./data";
import { formatFCFA } from "@/lib/utils";

// --- THEME & CONSTANTS ---
const COLORS = {
  bg: "#f1f3fb",
  cardBorder: "#e1e5f0",
  textMain: "#0f172a",
  textSec: "#566075",
  darkGreen: "#04391f",
  brandGreen: "#0a7a46",
  brightGreen: "#58e21c",
  yellow: "#ffd60a",
  blue: "#2563eb",

  status: {
    successBg: "#e3f6ea", successText: "#0b5b30",
    warningBg: "#fff1cf", warningText: "#7a4a00",
    errorBg: "#fde5e5", errorText: "#a11b1c",
    infoBg: "#e5edff", infoText: "#1a47a0",
    neutralBg: "#e9ecf4", neutralText: "#3f485e",
  },

  plans: {
    Starter: "#4fbd83",
    Pro: "#1f9a62",
    Business: "#0a6b3b"
  },

  funnel: ["#58c08a", "#2fa26a", "#16804d", "#085a32"]
};

// --- COMPONENTS ---

const Badge = ({ children, status = "neutral", icon: Icon }: { children: React.ReactNode, status?: string, icon?: any }) => {
  const styles: any = {
    info: { bg: COLORS.status.infoBg, text: COLORS.status.infoText },
    success: { bg: COLORS.status.successBg, text: COLORS.status.successText },
    warning: { bg: COLORS.status.warningBg, text: COLORS.status.warningText },
    error: { bg: COLORS.status.errorBg, text: COLORS.status.errorText },
    neutral: { bg: COLORS.status.neutralBg, text: COLORS.status.neutralText },
  };
  const style = styles[status] || styles.neutral;

  return (
    <span
      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-bold text-[12.5px]"
      style={{ backgroundColor: style.bg, color: style.text }}
    >
      {Icon && <Icon size={14} strokeWidth={2.5} />}
      {children}
    </span>
  );
};

const Card = ({ title, subtitle, children, className = "", rightElement }: any) => (
  <div className={`bg-white border rounded-[18px] p-6 shadow-sm ${className}`} style={{ borderColor: COLORS.cardBorder }}>
    <div className="flex justify-between items-start mb-4">
      <div>
        {title && <h3 className="text-lg font-bold text-slate-900">{title}</h3>}
        {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
      </div>
      {rightElement}
    </div>
    {children}
  </div>
);

const KpiCard = ({ icon: Icon, label, value, detail, trend }: any) => (
  <Card className="flex flex-col gap-1">
    <div className="flex items-center gap-2 text-slate-500 mb-2">
      <Icon size={20} strokeWidth={2} />
      <span className="text-sm font-medium">{label}</span>
    </div>
    <div className="text-[30px] font-bold text-slate-900">{value}</div>
    <div className={`text-sm ${trend === 'up' ? 'text-green-600' : trend === 'down' ? 'text-red-600' : 'text-slate-500'}`}>
      {detail}
    </div>
  </Card>
);

// --- MAIN APP ---

export default function AdminConsole() {
  const [activeTab, setActiveTab] = useState("apercu");
  const [selectedAccount, setSelectedAccount] = useState<Account | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [period, setPeriod] = useState<"7d" | "30d" | "90d">("30d");
  const [sidebarOpen, setSidebarOpen] = useState(true);

  // Data
  const kpis = useMemo(() => adminData.getKpis(period), [period]);
  const tasks = useMemo(() => adminData.getTasks(), []);
  const events = useMemo(() => adminData.getEvents(), []);

  // Grouped events for the UI
  const groupedEvents = useMemo(() => {
    // In a real app, logic to group by date
    return [
      { date: "Aujourd'hui", items: events.slice(0, 5) },
      { date: "Hier", items: events.slice(5, 10) },
      { date: "21 décembre", items: events.slice(10, 15) }
    ];
  }, [events]);

  // Toast helper
  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  useEffect(() => {
    const handleHash = () => {
      const hash = window.location.hash.replace("#", "");
      if (["apercu", "evenements", "a-traiter", "comptes", "paiements"].includes(hash)) {
        setActiveTab(hash);
      }
    };
    window.addEventListener("hashchange", handleHash);
    handleHash();
    return () => window.removeEventListener("hashchange", handleHash);
  }, []);

  const SidebarItem = ({ id, label, icon: Icon, badge }: any) => (
    <a
      href={`#${id}`}
      onClick={() => setActiveTab(id)}
      className={`flex items-center justify-between px-4 py-3 rounded-xl transition-all duration-200 group ${activeTab === id ? 'bg-[#58e21c] text-[#062b12]' : 'text-white/70 hover:text-white hover:bg-white/10'}`}
    >
      <div className="flex items-center gap-3">
        <Icon size={22} strokeWidth={2} className={activeTab === id ? 'text-[#062b12]' : 'text-white/70 group-hover:text-white'} />
        <span className="font-semibold">{label}</span>
      </div>
      {badge > 0 && (
        <span className="bg-[#ffd60a] text-[#7a4a00] text-[12px] font-bold px-2 py-0.5 rounded-full">
          {badge}
        </span>
      )}
    </a>
  );

  return (
    <div className="flex min-h-screen bg-[#f1f3fb] text-[#0f172a] font-inter">
      {/* Sidebar */}
      <aside
        className={`fixed left-0 top-0 h-full w-[248px] flex flex-col z-40 transition-transform duration-300 md:translate-x-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
        style={{ background: 'linear-gradient(to bottom, #04391f, #021f10)' }}
      >
        <button
          onClick={() => setSidebarOpen(false)}
          className="md:hidden absolute right-4 top-6 text-white/50 hover:text-white"
        >
          <X size={24} />
        </button>
        <div className="p-6 flex items-center gap-3">
          <div className="w-10 h-10 bg-[#58e21c] rounded-xl flex items-center justify-center">
            <Package className="text-[#062b12]" size={24} />
          </div>
          <div>
            <h1 className="text-white font-bold text-xl leading-tight">StockPilot</h1>
            <p className="text-white/50 text-[11px] uppercase tracking-wider font-bold">Console Administrateur</p>
          </div>
        </div>

        <nav className="flex-1 px-3 mt-4 space-y-1">
          <SidebarItem id="apercu" label="Aperçu" icon={Home} />
          <SidebarItem id="evenements" label="Événements" icon={Zap} />
          <SidebarItem id="a-traiter" label="À traiter" icon={ClipboardList} badge={tasks.filter(t => t.status === 'open').length} />
          <SidebarItem id="comptes" label="Comptes" icon={Users} />
          <SidebarItem id="paiements" label="Paiements" icon={CreditCard} />
        </nav>

        <div className="p-4 mt-auto">
          <div className="bg-white/5 rounded-2xl p-4 flex items-center gap-3 border border-white/10">
            <div className="w-10 h-10 bg-[#ffd60a] rounded-full flex items-center justify-center font-bold text-[#7a4a00]">
              AD
            </div>
            <div className="overflow-hidden">
              <p className="text-white font-bold text-sm truncate">Administrateur</p>
              <p className="text-white/40 text-[11px] truncate">Propriétaire plateforme</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 md:ml-[248px] p-7 min-w-0">
        <button
          onClick={() => setSidebarOpen(true)}
          className="md:hidden mb-4 p-2 bg-white rounded-lg border border-[#e1e5f0] text-[#04391f]"
        >
          <Menu size={20} />
        </button>
        <header className="flex flex-col md:flex-row md:items-center justify-between mb-8 gap-4">
          <div>
            <h2 className="text-[26px] font-extrabold text-[#0f172a]">
              {activeTab === "apercu" && "Aperçu"}
              {activeTab === "evenements" && "Événements"}
              {activeTab === "a-traiter" && "À traiter"}
              {activeTab === "comptes" && "Comptes"}
              {activeTab === "paiements" && "Paiements"}
            </h2>
            <p className="text-[#566075]">
              {activeTab === "apercu" && "Vue d'ensemble de votre activité"}
              {activeTab === "evenements" && "Ce qui vient de se passer sur la plateforme"}
              {activeTab === "a-traiter" && "Actions requises pour vos clients"}
              {activeTab === "comptes" && "Gérez votre base de clients"}
              {activeTab === "paiements" && "Suivi des encaissements"}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="bg-[#fff1cf] text-[#7a4a00] px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-2">
              Données d'exemple
            </div>
            <div className="bg-white border border-[#e1e5f0] px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-2">
              <span className="w-2 h-2 bg-[#58e21c] rounded-full animate-pulse shadow-[0_0_8px_#58e21c]"></span>
              En direct (simulation)
            </div>
          </div>
        </header>

        {activeTab === "apercu" && (
          <div className="space-y-6">
            {/* Period Selector */}
            <div className="flex bg-white border border-[#e1e5f0] p-1 rounded-xl w-fit">
              {(["7d", "30d", "90d"] as const).map(p => (
                <button
                  key={p}
                  onClick={() => setPeriod(p)}
                  className={`px-4 py-1.5 rounded-lg text-sm font-bold transition-all ${period === p ? 'bg-[#04391f] text-white' : 'text-[#566075] hover:bg-[#f1f3fb]'}`}
                >
                  {p === "7d" ? "7 jours" : p === "30d" ? "30 jours" : "90 jours"}
                </button>
              ))}
            </div>

            {/* KPI Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              <KpiCard icon={Users} label="Comptes" value={kpis.accounts} detail={`+21 sur ${period === '7d' ? '7' : period === '30d' ? '30' : '90'} jours`} />
              <KpiCard icon={Clock} label="Essais en cours" value={kpis.trials} detail="3 se terminent sous 3 jours" />
              <KpiCard icon={ShieldCheck} label="Abonnés actifs" value={kpis.activeSubscribers} detail="2 en période de grâce" />
              <KpiCard icon={Coins} label={`Encaissé sur ${period === '7d' ? '7' : period === '30d' ? '30' : '90'} jours`} value={formatFCFA(kpis.revenue)} detail="-26 % par rapport à la période précédente" trend="down" />
              <KpiCard icon={RefreshCw} label="Revenu mensuel récurrent" value={formatFCFA(kpis.mrr)} detail="Abonnements actifs et en grâce" />
              <KpiCard icon={Percent} label="Conversion essai → abonné" value={`${kpis.conversion} %`} detail="24 abonnés sur 54 essais terminés" />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card
                title="Nouvelles inscriptions"
                subtitle="17 inscriptions sur 30 jours"
                className="lg:col-span-1.5"
                rightElement={<button className="text-xs font-bold border rounded-lg px-3 py-2 hover:bg-slate-50">Voir en tableau</button>}
              >
                <div className="mt-4">
                  <p className="text-xs text-slate-500 mb-6">Pic : <span className="font-bold text-slate-900">2 inscriptions</span> · 24 nov.</p>
                  <div className="h-[220px] w-full bg-slate-50/50 rounded-lg flex items-end justify-between px-2 pb-6 relative">
                    {/* Simplified bar graph mockup */}
                    {adminData.getSignups(period).map((s, i) => (
                      <div
                        key={i}
                        className="group relative flex-1 flex justify-center"
                      >
                        <div
                          className="w-[68%] bg-[#0a7a46] rounded-t-[3px] hover:bg-[#04391f] transition-colors cursor-pointer"
                          style={{ height: `${s.count * 60}px`, minHeight: s.count > 0 ? '4px' : '0' }}
                        ></div>
                        {/* Tooltip placeholder */}
                        <div className="absolute bottom-full mb-2 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10 bg-[#0f172a] text-white text-[10px] py-1 px-2 rounded whitespace-nowrap">
                          {s.count} inscription(s) · {s.date}
                        </div>
                      </div>
                    ))}
                    {/* Grid lines */}
                    <div className="absolute inset-0 flex flex-col justify-between pointer-events-none py-6 px-0">
                      <div className="border-t border-slate-200 w-full relative">
                        <span className="absolute -left-6 -top-2 text-[10px] text-slate-400">4</span>
                      </div>
                      <div className="border-t border-slate-200 w-full relative">
                        <span className="absolute -left-6 -top-2 text-[10px] text-slate-400">2</span>
                      </div>
                      <div className="border-t border-slate-200 w-full relative">
                        <span className="absolute -left-6 -top-2 text-[10px] text-slate-400">0</span>
                      </div>
                    </div>
                    {/* X-axis labels */}
                    <div className="absolute bottom-1 left-0 w-full flex justify-between px-4 text-[10px] text-slate-400">
                      <span>23 nov.</span>
                      <span>7 déc.</span>
                      <span>22 déc.</span>
                    </div>
                  </div>
                </div>
              </Card>

              <Card title="Activation des nouveaux comptes" subtitle="Combien vont jusqu'au paiement">
                <div className="space-y-6 mt-6">
                  {adminData.getFunnel(period).map((item, i) => (
                    <div key={i} className="space-y-2">
                      <div className="flex justify-between text-sm font-bold">
                        <span>{item.label}</span>
                        <span>{item.value} <span className="text-slate-400 font-medium ml-1">{i > 0 && `${item.percentage} %`}</span></span>
                      </div>
                      <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-1000"
                          style={{ width: `${item.percentage}%`, backgroundColor: COLORS.funnel[i] }}
                        ></div>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
               <Card title="Revenu mensuel récurrent" subtitle="Par plan, abonnés actifs et en période de grâce">
                 <div className="mt-4 mb-6">
                   <div className="text-[28px] font-bold text-slate-900">{formatFCFA(kpis.mrr)} <span className="text-base font-medium text-slate-400">/ mois</span></div>
                 </div>
                 <div className="space-y-6">
                   {adminData.getMrrByPlan().map((item, i) => (
                     <div key={i} className="space-y-2">
                       <div className="flex justify-between text-sm font-bold">
                         <span>{item.label}</span>
                         <span>{formatFCFA(item.amount)} <span className="text-slate-400 font-medium ml-1">{item.accounts} comptes</span></span>
                       </div>
                       <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                         <div
                           className="h-full rounded-full"
                           style={{ width: `${(item.amount / kpis.mrr) * 100}%`, backgroundColor: Object.values(COLORS.plans)[i] }}
                         ></div>
                       </div>
                     </div>
                   ))}
                 </div>
               </Card>

               <Card title="À traiter maintenant" subtitle="Les actions les plus urgentes" rightElement={<button onClick={() => setActiveTab("a-traiter")} className="text-xs font-bold border rounded-lg px-3 py-2 hover:bg-slate-50">Tout voir</button>}>
                 <div className="space-y-3 mt-4">
                   {tasks.slice(0, 4).map(task => (
                     <div key={task.id} className="p-4 bg-slate-50/50 border rounded-2xl flex items-center justify-between gap-4">
                       <div className="flex items-center gap-4">
                         <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${task.type.includes('échoué') ? 'bg-[#fde5e5] text-[#a11b1c]' : 'bg-[#fff1cf] text-[#7a4a00]'}`}>
                           {task.type.includes('échoué') ? <X size={20} strokeWidth={2.5} /> : <Clock size={20} strokeWidth={2.5} />}
                         </div>
                         <div>
                           <p className="text-sm font-bold text-slate-900 line-clamp-1">{task.title}</p>
                           <p className="text-xs text-slate-500">{task.detail}</p>
                         </div>
                       </div>
                       <button onClick={() => { setSelectedAccount(adminData.getAccount(task.accountId) || null); }} className="text-xs font-bold border bg-white rounded-lg px-4 py-2 hover:bg-slate-50 shadow-sm">Ouvrir</button>
                     </div>
                   ))}
                 </div>
               </Card>
            </div>
          </div>
        )}

        {activeTab === "evenements" && (
          <div className="bg-white border border-[#e1e5f0] rounded-[18px] overflow-hidden">
            <div className="p-6 border-b border-[#e1e5f0] flex flex-wrap items-center justify-between gap-4">
               <div className="flex gap-2">
                 {["Tous", "Inscriptions", "Paiements", "Abonnements", "À surveiller"].map(f => (
                   <button key={f} className={`px-4 py-2 rounded-full text-sm font-bold border transition-all ${f === 'Tous' ? 'bg-[#04391f] text-white border-[#04391f]' : 'bg-white text-[#566075] border-[#e1e5f0] hover:bg-slate-50'}`}>
                     {f} {f === 'Tous' ? '(245)' : ''}
                   </button>
                 ))}
               </div>
               <div className="flex gap-3 flex-1 min-w-[200px]">
                 <div className="relative flex-1">
                   <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                   <input
                     type="text"
                     placeholder="Rechercher par boutique..."
                     className="w-full pl-10 pr-4 py-2 rounded-xl border border-[#e1e5f0] focus:ring-2 focus:ring-[#2563eb] focus:border-transparent outline-none text-sm"
                   />
                 </div>
                 <button className="bg-slate-100 text-slate-700 px-4 py-2 rounded-xl text-sm font-bold hover:bg-slate-200 transition-colors">Simuler un événement</button>
               </div>
            </div>
            <div className="divide-y divide-[#e1e5f0]">
               {groupedEvents.map((group, groupIdx) => (
                 <React.Fragment key={groupIdx}>
                   <div className="px-6 py-3 bg-slate-50/50">
                     <span className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">{group.date}</span>
                   </div>
                   {group.items.map((event, i) => (
                     <button
                      key={event.id}
                      onClick={() => setSelectedAccount(adminData.getAccount(event.accountId) || null)}
                      className={`w-full text-left px-6 py-4 flex items-center justify-between hover:bg-slate-50 transition-colors group ${groupIdx === 0 && i === 0 ? 'bg-green-50/50' : ''}`}
                     >
                       <div className="flex items-center gap-4">
                         <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                           event.status === 'success' ? 'bg-[#e3f6ea] text-[#0b5b30]' :
                           event.status === 'info' ? 'bg-[#e5edff] text-[#1a47a0]' :
                           'bg-[#fff1cf] text-[#7a4a00]'
                         }`}>
                           {event.type === 'Inscription' ? <UserPlus size={20} /> : <Coins size={20} />}
                         </div>
                         <div>
                           <p className="font-bold text-slate-900 group-hover:text-[#0a7a46] transition-colors">{event.accountName} {event.type === 'Inscription' ? "s'est inscrit" : `a souscrit au plan ${event.plan}`}</p>
                           <p className="text-sm text-slate-500">{event.detail}</p>
                         </div>
                       </div>
                       <div className="flex items-center gap-6">
                         <Badge status={event.status}>{event.type}</Badge>
                         <span className="text-sm text-slate-400 min-w-[80px] text-right">{event.time}</span>
                       </div>
                     </button>
                   ))}
                 </React.Fragment>
               ))}
               <div className="p-6 text-center">
                 <button className="text-sm font-bold border border-[#e1e5f0] px-6 py-2.5 rounded-xl hover:bg-slate-50 transition-colors">Afficher plus d'événements</button>
               </div>
            </div>
          </div>
        )}

        {activeTab === "a-traiter" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
              <KpiCard icon={ClipboardList} label="Tâches ouvertes" value={tasks.filter(t => t.status === 'open').length} detail="Sur 24 au total" />
              <KpiCard icon={AlertCircle} label="Paiements à traiter" value="5" detail="Échoués ou à vérifier" />
              <KpiCard icon={CheckCircle} label="Tâches faites" value="19" detail="Aujourd'hui" />
            </div>

            <Card title="File d'actions" subtitle="Tâches prioritaires à effectuer">
               <div className="mt-4 space-y-3">
                 {tasks.map(task => (
                   <div key={task.id} className="p-4 bg-slate-50/50 border border-[#e1e5f0] rounded-2xl flex items-center justify-between group">
                     <div className="flex items-center gap-4">
                       <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${task.type.includes('échoué') ? 'bg-[#fde5e5] text-[#a11b1c]' : 'bg-[#fff1cf] text-[#7a4a00]'}`}>
                         {task.type.includes('échoué') ? <X size={24} strokeWidth={2.5} /> : <Clock size={24} strokeWidth={2.5} />}
                       </div>
                       <div>
                         <p className="font-bold text-slate-900">{task.title}</p>
                         <p className="text-sm text-slate-500">{task.detail}</p>
                       </div>
                     </div>
                     <div className="flex gap-3">
                       <button onClick={() => setSelectedAccount(adminData.getAccount(task.accountId) || null)} className="bg-white border border-[#e1e5f0] px-4 py-2 rounded-xl text-sm font-bold hover:bg-slate-50 transition-colors shadow-sm">Ouvrir</button>
                       <button onClick={() => showToast("Tâche marquée comme terminée")} className="bg-[#04391f] text-white px-4 py-2 rounded-xl text-sm font-bold hover:bg-[#062b12] transition-colors shadow-sm">Marquer comme fait</button>
                     </div>
                   </div>
                 ))}
               </div>
            </Card>
          </div>
        )}

        {activeTab === "comptes" && (
          <div className="bg-white border border-[#e1e5f0] rounded-[18px] overflow-hidden shadow-sm">
             <div className="p-6 border-b border-[#e1e5f0] space-y-4">
               <div className="flex flex-wrap items-center justify-between gap-4">
                 <div className="flex gap-2 overflow-x-auto pb-2 md:pb-0 scrollbar-hide">
                   {["Tous", "Essais", "Actifs", "En grâce", "Lecture seule", "Inactifs"].map(f => (
                     <button key={f} className={`whitespace-nowrap px-4 py-2 rounded-full text-sm font-bold border transition-all ${f === 'Tous' ? 'bg-[#04391f] text-white border-[#04391f]' : 'bg-white text-[#566075] border-[#e1e5f0] hover:bg-slate-50'}`}>
                       {f} {f === 'Tous' ? '(66)' : ''}
                     </button>
                   ))}
                 </div>
                 <span className="text-sm font-bold text-slate-400">66 comptes</span>
               </div>
               <div className="flex flex-wrap gap-4">
                 <div className="relative flex-1 min-w-[280px]">
                   <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                   <input type="text" placeholder="Rechercher par boutique ou ville..." className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#e1e5f0] focus:ring-2 focus:ring-[#2563eb] focus:border-transparent outline-none text-sm" />
                 </div>
                 <div className="flex items-center gap-2 bg-slate-50 border border-[#e1e5f0] px-4 py-2.5 rounded-xl cursor-pointer">
                   <span className="text-sm text-slate-500 font-medium">Trier par :</span>
                   <span className="text-sm font-bold">Plus récents</span>
                   <ChevronDown size={16} />
                 </div>
               </div>
             </div>
             <div className="overflow-x-auto">
               <table className="w-full text-left border-collapse">
                 <thead>
                   <tr className="bg-slate-50/50 text-[11px] font-bold text-slate-400 uppercase tracking-widest">
                     <th className="px-6 py-4">Boutique</th>
                     <th className="px-6 py-4">Plan</th>
                     <th className="px-6 py-4">Statut</th>
                     <th className="px-6 py-4">Échéance</th>
                     <th className="px-6 py-4">Dernière activité</th>
                     <th className="px-6 py-4 text-right">Revenu / mois</th>
                   </tr>
                 </thead>
                 <tbody className="divide-y divide-[#e1e5f0]">
                   {adminData.getAccounts().slice(0, 15).map(acc => (
                     <tr key={acc.id} onClick={() => setSelectedAccount(acc)} className="hover:bg-slate-50 transition-colors cursor-pointer group">
                       <td className="px-6 py-4">
                         <div className="font-bold text-slate-900 group-hover:text-[#0a7a46] transition-colors">{acc.name}</div>
                         <div className="text-xs text-slate-500">{acc.city} · {acc.id}</div>
                       </td>
                       <td className="px-6 py-4">
                         <div className="font-bold text-sm" style={{ color: COLORS.plans[acc.plan] }}>{acc.plan}</div>
                         <div className="text-xs text-slate-500">Mensuel</div>
                       </td>
                       <td className="px-6 py-4">
                         <Badge status={
                           acc.status === 'Actif' ? 'success' :
                           acc.status === 'Essai' ? 'info' :
                           acc.status === 'En grâce' || acc.status === 'Lecture seule' ? 'warning' : 'neutral'
                         }>
                           {acc.status}
                         </Badge>
                       </td>
                       <td className="px-6 py-4">
                         <div className="text-sm font-medium">30 déc. 2026</div>
                         <div className="text-xs text-slate-500">Fin d'essai dans 7 j</div>
                       </td>
                       <td className="px-6 py-4 text-sm text-slate-500">{acc.lastActivity}</td>
                       <td className="px-6 py-4 text-right font-bold text-sm">
                         {acc.revenue ? formatFCFA(acc.revenue) : "—"}
                       </td>
                     </tr>
                   ))}
                 </tbody>
               </table>
             </div>
          </div>
        )}

        {activeTab === "paiements" && (
           <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                <KpiCard icon={CreditCard} label="Encaissé sur 30 jours" value="153 000 FCFA" detail="24 paiements réussis" />
                <KpiCard icon={X} label="Paiements échoués" value="2" detail="À relancer" />
                <KpiCard icon={Clock} label="En attente" value="1" detail="À vérifier" />
              </div>

              <div className="bg-white border border-[#e1e5f0] rounded-[18px] overflow-hidden shadow-sm">
                 <div className="p-6 border-b border-[#e1e5f0] flex flex-wrap items-center justify-between gap-4">
                    <div className="flex gap-2">
                       {["Tous", "Réussis", "Échoués", "En attente"].map(f => (
                         <button key={f} className={`px-4 py-2 rounded-full text-sm font-bold border transition-all ${f === 'Tous' ? 'bg-[#04391f] text-white border-[#04391f]' : 'bg-white text-[#566075] border-[#e1e5f0] hover:bg-slate-50'}`}>
                           {f}
                         </button>
                       ))}
                    </div>
                    <div className="relative flex-1 min-w-[200px]">
                       <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                       <input type="text" placeholder="Recherche par boutique ou référence..." className="w-full pl-10 pr-4 py-2 rounded-xl border border-[#e1e5f0] focus:ring-2 focus:ring-[#2563eb] focus:border-transparent outline-none text-sm" />
                    </div>
                 </div>
                 <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                       <thead>
                          <tr className="bg-slate-50/50 text-[11px] font-bold text-slate-400 uppercase tracking-widest">
                             <th className="px-6 py-4">Référence</th>
                             <th className="px-6 py-4">Boutique</th>
                             <th className="px-6 py-4">Plan & Durée</th>
                             <th className="px-6 py-4 text-right">Montant</th>
                             <th className="px-6 py-4">Moyen</th>
                             <th className="px-6 py-4">Statut</th>
                             <th className="px-6 py-4">Date</th>
                          </tr>
                       </thead>
                       <tbody className="divide-y divide-[#e1e5f0]">
                          {adminData.getPayments().map(p => (
                             <tr key={p.id} className="hover:bg-slate-50 transition-colors group cursor-pointer" onClick={() => setSelectedAccount(adminData.getAccounts().find(a => a.name === p.accountName) || null)}>
                                <td className="px-6 py-4 font-mono text-xs text-slate-500">{p.ref}</td>
                                <td className="px-6 py-4 font-bold text-slate-900 group-hover:text-[#0a7a46] transition-colors">{p.accountName}</td>
                                <td className="px-6 py-4">
                                   <div className="text-sm font-bold" style={{ color: COLORS.plans[p.plan as keyof typeof COLORS.plans] }}>{p.plan}</div>
                                   <div className="text-xs text-slate-500">{p.duration}</div>
                                </td>
                                <td className="px-6 py-4 text-right font-bold text-slate-900">{formatFCFA(p.amount)}</td>
                                <td className="px-6 py-4 text-sm text-slate-500">{p.moyen}</td>
                                <td className="px-6 py-4">
                                   <Badge status={p.status === 'Réussi' ? 'success' : p.status === 'Échoué' ? 'error' : 'warning'}>
                                      {p.status}
                                   </Badge>
                                </td>
                                <td className="px-6 py-4 text-sm text-slate-400">{p.date}</td>
                             </tr>
                          ))}
                       </tbody>
                    </table>
                 </div>
              </div>
           </div>
        )}
      </main>

      {/* Account Sidebar/Drawer Overlay */}
      {selectedAccount && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px] transition-opacity duration-300"
            onClick={() => setSelectedAccount(null)}
          ></div>
          <div className="relative w-full max-w-[440px] bg-white h-full shadow-2xl flex flex-col animate-in slide-in-from-right duration-300">
             <div className="p-6 border-b border-[#e1e5f0] flex items-center justify-between">
                <div>
                   <h3 className="text-xl font-bold text-slate-900">{selectedAccount.name}</h3>
                   <p className="text-sm text-slate-500">{selectedAccount.city} · {selectedAccount.id}</p>
                </div>
                <button
                  onClick={() => setSelectedAccount(null)}
                  className="p-2 hover:bg-slate-100 rounded-full transition-colors text-slate-400"
                >
                  <X size={24} />
                </button>
             </div>

             <div className="flex-1 overflow-y-auto p-6 space-y-8">
                <div className="flex justify-start">
                   <Badge status={selectedAccount.status === 'Actif' ? 'success' : selectedAccount.status === 'Essai' ? 'info' : 'warning'}>
                      {selectedAccount.status}
                   </Badge>
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-6">
                   <div>
                      <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mb-1">Plan et durée</p>
                      <p className="font-bold text-slate-900" style={{ color: COLORS.plans[selectedAccount.plan] }}>{selectedAccount.plan} · Mensuel</p>
                   </div>
                   <div>
                      <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mb-1">Échéance</p>
                      <p className="font-bold text-slate-900">30 déc. 2026</p>
                   </div>
                   <div>
                      <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mb-1">Boutiques / users</p>
                      <p className="font-bold text-slate-900">{selectedAccount.shops} boutiques · {selectedAccount.users} users</p>
                   </div>
                   <div>
                      <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mb-1">Produits</p>
                      <p className="font-bold text-slate-900">{selectedAccount.products} produits</p>
                   </div>
                   <div>
                      <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mb-1">Dernière activité</p>
                      <p className="font-bold text-slate-900">{selectedAccount.lastActivity}</p>
                   </div>
                   <div>
                      <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mb-1">Revenu mensuel</p>
                      <p className="font-bold text-slate-900 text-[#0a7a46]">{selectedAccount.revenue ? formatFCFA(selectedAccount.revenue) : "0 FCFA"}</p>
                   </div>
                </div>

                <div className="space-y-4">
                   <p className="text-sm font-bold text-slate-900">Actions</p>
                   <div className="grid grid-cols-1 gap-3">
                      {selectedAccount.status === 'Essai' && (
                        <button
                          onClick={() => showToast("Essai prolongé de 7 jours")}
                          className="bg-[#04391f] text-white py-3 rounded-xl font-bold hover:bg-[#062b12] transition-all shadow-md active:scale-[0.98]"
                        >
                          Prolonger l'essai de 7 jours
                        </button>
                      )}
                      <button
                        onClick={() => showToast("Démonstration : aucun message n'a été envoyé")}
                        className="bg-white border border-[#e1e5f0] text-slate-900 py-3 rounded-xl font-bold hover:bg-slate-50 transition-all active:scale-[0.98]"
                      >
                        Envoyer un rappel
                      </button>
                      <button
                        onClick={() => { navigator.clipboard.writeText(selectedAccount.id); showToast("Identifiant copié !"); }}
                        className="bg-white border border-[#e1e5f0] text-slate-900 py-3 rounded-xl font-bold hover:bg-slate-50 transition-all active:scale-[0.98]"
                      >
                        Copier l'identifiant du compte
                      </button>
                   </div>
                </div>

                <div className="space-y-4">
                   <div className="flex items-center justify-between">
                      <p className="text-sm font-bold text-slate-900">Historique récent</p>
                      <button className="text-xs font-bold text-[#0a7a46] hover:underline">Voir tout</button>
                   </div>
                   <div className="space-y-4 relative before:absolute before:left-[19px] before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-100">
                      {[1, 2, 3].map(i => (
                        <div key={i} className="flex gap-4 relative">
                           <div className="w-10 h-10 rounded-xl bg-slate-100 border border-white z-10 flex items-center justify-center shrink-0">
                              <Zap size={18} className="text-slate-400" />
                           </div>
                           <div className="pt-1">
                              <p className="text-sm font-bold text-slate-900 leading-tight">Mise à jour de stock</p>
                              <p className="text-xs text-slate-500">il y a {i} jour{i > 1 ? 's' : ''}</p>
                           </div>
                        </div>
                      ))}
                   </div>
                </div>
             </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[100] animate-in fade-in slide-in-from-bottom-4 duration-300">
           <div className="bg-[#0f172a] text-white px-6 py-3 rounded-2xl shadow-2xl font-bold text-sm flex items-center gap-3">
              <div className="w-5 h-5 bg-white/20 rounded-full flex items-center justify-center">
                 <CheckCircle size={14} />
              </div>
              {toast}
           </div>
        </div>
      )}

      <style jsx global>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');

        .font-inter {
          font-family: 'Inter', sans-serif;
        }

        .scrollbar-hide::-webkit-scrollbar {
          display: none;
        }
        .scrollbar-hide {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }

        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }
        .animate-pulse {
          animation: pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;
        }
      `}</style>
    </div>
  );
}
