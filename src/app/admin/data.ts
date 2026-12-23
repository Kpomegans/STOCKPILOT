
// --- MODULE DE DONNÉES D'EXEMPLE (adminData.ts) ---

export interface Account {
  id: string;
  name: string;
  city: string;
  plan: "Starter" | "Pro" | "Business";
  status: "Essai" | "Actif" | "En grâce" | "Lecture seule" | "Inactif" | "Essai terminé";
  expiry: string;
  shops: number;
  users: number;
  products: number;
  lastActivity: string;
  revenue: number | null;
  history: AdminEvent[];
}

export interface AdminEvent {
  id: string;
  type: string;
  accountName: string;
  accountId: string;
  detail: string;
  time: string;
  date: string;
  category: "Inscriptions" | "Paiements" | "Abonnements" | "À surveiller" | "Tous";
  status: "info" | "success" | "warning" | "error" | "neutral";
  amount?: string;
  moyen?: string;
  plan?: string;
}

export interface Payment {
  id: string;
  ref: string;
  accountName: string;
  plan: string;
  duration: "Mensuel" | "Trimestriel" | "Annuel";
  amount: number;
  moyen: string;
  status: "Réussi" | "Échoué" | "En attente";
  date: string;
}

export interface Task {
  id: string;
  type: string;
  title: string;
  detail: string;
  accountId: string;
  accountName: string;
  status: "open" | "done";
  urgency: number; // Lower is more urgent
}

const cities = ["Lomé", "Cotonou", "Kara", "Porto-Novo", "Parakou", "Sokodé", "Abomey-Calavi", "Atakpamé", "Bohicon", "Aného"];
const prefixes = ["Boutique", "Quincaillerie", "Mini-Market", "Pharmacie", "Cosmétiques", "Bazar"];
const suffixes = ["Espoir", "du Port", "du Centre", "Excellence", "Soleil", "Aurore", "Horizon", "Providence"];

// Reproducible data generation
const generateAccounts = (): Account[] => {
  const accounts: Account[] = [];

  // 13 in trial (3 ending in 1-3 days)
  for (let i = 0; i < 13; i++) {
    const isEndingSoon = i < 3;
    accounts.push({
      id: `ACC-100${i}`,
      name: `${prefixes[i % prefixes.length]} ${suffixes[i % suffixes.length]}`,
      city: cities[i % cities.length],
      plan: "Starter",
      status: "Essai",
      expiry: isEndingSoon ? "2026-12-25" : "2027-01-15",
      shops: 1,
      users: 1,
      products: Math.floor(Math.random() * 90) + 1,
      lastActivity: "il y a 2 h",
      revenue: null,
      history: []
    });
  }

  // 16 active (40% Starter, 45% Pro, 15% Business)
  for (let i = 0; i < 16; i++) {
    let plan: "Starter" | "Pro" | "Business" = "Starter";
    if (i >= 6 && i < 13) plan = "Pro";
    if (i >= 13) plan = "Business";

    accounts.push({
      id: `ACC-200${i}`,
      name: `${prefixes[(i + 13) % prefixes.length]} ${suffixes[(i + 13) % suffixes.length]}`,
      city: cities[(i + 13) % cities.length],
      plan,
      status: "Actif",
      expiry: "2027-05-10",
      shops: plan === "Business" ? 5 : plan === "Pro" ? 3 : 1,
      users: plan === "Business" ? 10 : plan === "Pro" ? 3 : 1,
      products: 150,
      lastActivity: "Hier",
      revenue: plan === "Starter" ? 3000 : plan === "Pro" ? 5000 : 15000,
      history: []
    });
  }

  // 2 in grace
  for (let i = 0; i < 2; i++) {
    accounts.push({
      id: `ACC-300${i}`,
      name: `${prefixes[(i + 29) % prefixes.length]} ${suffixes[(i + 29) % suffixes.length]}`,
      city: cities[(i + 29) % cities.length],
      plan: "Pro",
      status: "En grâce",
      expiry: "2026-12-20",
      shops: 3,
      users: 3,
      products: 120,
      lastActivity: "il y a 3 j",
      revenue: 5000,
      history: []
    });
  }

  // 2 in read-only
  for (let i = 0; i < 2; i++) {
    accounts.push({
      id: `ACC-400${i}`,
      name: `${prefixes[(i + 31) % prefixes.length]} ${suffixes[(i + 31) % suffixes.length]}`,
      city: cities[(i + 31) % cities.length],
      plan: "Starter",
      status: "Lecture seule",
      expiry: "2026-12-10",
      shops: 1,
      users: 1,
      products: 50,
      lastActivity: "il y a 10 j",
      revenue: 3000,
      history: []
    });
  }

  // 3 inactive
  for (let i = 0; i < 3; i++) {
    accounts.push({
      id: `ACC-500${i}`,
      name: `${prefixes[(i + 33) % prefixes.length]} ${suffixes[(i + 33) % suffixes.length]}`,
      city: cities[(i + 33) % cities.length],
      plan: "Starter",
      status: "Inactif",
      expiry: "2026-11-20",
      shops: 1,
      users: 1,
      products: 10,
      lastActivity: "il y a 1 mois",
      revenue: null,
      history: []
    });
  }

  // 30 trials ended
  for (let i = 0; i < 30; i++) {
    accounts.push({
      id: `ACC-600${i}`,
      name: `${prefixes[(i + 36) % prefixes.length]} ${suffixes[(i + 36) % suffixes.length]}`,
      city: cities[(i + 36) % cities.length],
      plan: "Starter",
      status: "Essai terminé",
      expiry: "2026-11-20",
      shops: 1,
      users: 1,
      products: 5,
      lastActivity: "il y a 1 mois",
      revenue: null,
      history: []
    });
  }

  return accounts;
};

const allAccounts = generateAccounts();

export const adminData = {
  getKpis: (periode: "7d" | "30d" | "90d") => {
    return {
      accounts: 70,
      trials: 16,
      activeSubscribers: 17,
      revenue: 153000,
      mrr: 129645,
      conversion: 44
    };
  },
  getSignups: (periode: "7d" | "30d" | "90d") => {
    return [
      { date: "23 nov.", count: 1 },
      { date: "24 nov.", count: 2 },
      { date: "25 nov.", count: 1 },
      { date: "26 nov.", count: 0 },
      { date: "27 nov.", count: 1 },
      { date: "28 nov.", count: 1 },
      { date: "29 nov.", count: 0 },
      { date: "30 nov.", count: 0 },
      { date: "1 déc.", count: 1 },
      { date: "2 déc.", count: 1 },
      { date: "3 déc.", count: 0 },
      { date: "4 déc.", count: 1 },
      { date: "5 déc.", count: 1 },
      { date: "6 déc.", count: 0 },
      { date: "7 déc.", count: 0 },
      { date: "8 déc.", count: 0 },
      { date: "9 déc.", count: 0 },
      { date: "10 déc.", count: 1 },
      { date: "11 déc.", count: 1 },
      { date: "12 déc.", count: 0 },
      { date: "13 déc.", count: 0 },
      { date: "14 déc.", count: 1 },
      { date: "15 déc.", count: 1 },
      { date: "16 déc.", count: 1 },
      { date: "17 déc.", count: 2 },
      { date: "18 déc.", count: 0 },
      { date: "19 déc.", count: 0 },
      { date: "20 déc.", count: 0 },
      { date: "21 déc.", count: 1 },
      { date: "22 déc.", count: 0 },
    ];
  },
  getFunnel: (periode: "7d" | "30d" | "90d") => {
    return [
      { label: "Inscrits", value: 22, percentage: 100 },
      { label: "Ont ajouté des produits", value: 11, percentage: 50 },
      { label: "Ont fait une vente", value: 8, percentage: 36 },
      { label: "Sont devenus abonnés", value: 5, percentage: 23 },
    ];
  },
  getMrrByPlan: () => {
    return [
      { label: "Starter", amount: 14316, accounts: 5 },
      { label: "Pro", amount: 44500, accounts: 9 },
      { label: "Business", amount: 70829, accounts: 5 },
    ];
  },
  getEvents: (filtre: string = "Tous", recherche: string = "", page: number = 1): AdminEvent[] => {
    const events: AdminEvent[] = [
      { id: "e1", type: "Nouvel abonné", accountName: "Cosmétiques Horizon", accountId: "ACC-2001", detail: "5 000 FCFA · Carte bancaire", time: "à l'instant", date: "2026-12-23", category: "Paiements", status: "success", amount: "5 000 FCFA", moyen: "Carte bancaire", plan: "Pro" },
      { id: "e2", type: "Inscription", accountName: "Cosmétiques Horizon", accountId: "ACC-2001", detail: "Essai de 30 jours démarré · Bohicon", time: "il y a 1 min", date: "2026-12-23", category: "Inscriptions", status: "info" },
      { id: "e3", type: "Inscription", accountName: "Quincaillerie Providence", accountId: "ACC-1005", detail: "Essai de 30 jours démarré · Bohicon", time: "il y a 3 min", date: "2026-12-23", category: "Inscriptions", status: "info" },
      { id: "e4", type: "Nouvel abonné", accountName: "Bazar Aurore", accountId: "ACC-2015", detail: "15 000 FCFA · Mobile Money", time: "il y a 3 min", date: "2026-12-23", category: "Paiements", status: "success", amount: "15 000 FCFA", moyen: "Mobile Money", plan: "Business" },
      { id: "e5", type: "Inscription", accountName: "Boutique Aurore", accountId: "ACC-6005", detail: "Essai de 30 jours démarré · Parakou", time: "il y a 15 min", date: "2026-12-23", category: "Inscriptions", status: "info" },
      { id: "e6", type: "Inscription", accountName: "Pharmacie Excellence", accountId: "ACC-1010", detail: "Essai de 30 jours démarré · Porto-Novo", time: "il y a 16 min", date: "2026-12-23", category: "Inscriptions", status: "info" },
    ];
    return events;
  },
  getTasks: (): Task[] => {
    return [
      { id: "t1", type: "Paiement à vérifier", title: "Paiement à vérifier : Quincaillerie Excellence", detail: "5 000 FCFA · il y a 43 min", accountId: "ACC-1003", accountName: "Quincaillerie Excellence", status: "open", urgency: 1 },
      { id: "t2", type: "Paiement à vérifier", title: "Paiement à vérifier : Quincaillerie du Centre", detail: "5 000 FCFA · il y a 1 h", accountId: "ACC-1004", accountName: "Quincaillerie du Centre", status: "open", urgency: 1 },
      { id: "t3", type: "Paiement à vérifier", title: "Paiement à vérifier : Mini-Market du Centre", detail: "3 000 FCFA · il y a 1 h", accountId: "ACC-1005", accountName: "Mini-Market du Centre", status: "open", urgency: 1 },
      { id: "t4", type: "Paiement échoué", title: "Paiement échoué : Alimentation Soleil", detail: "5 000 FCFA · Carte bancaire · il y a 4 h", accountId: "ACC-1006", accountName: "Alimentation Soleil", status: "open", urgency: 0 },
    ];
  },
  getAccounts: (filtre: string = "Tous", recherche: string = "", tri: string = "Plus récents"): Account[] => {
    return allAccounts;
  },
  getAccount: (id: string): Account | undefined => {
    return allAccounts.find(a => a.id === id);
  },
  getPayments: (filtre: string = "Tous", recherche: string = ""): Payment[] => {
    return [
      { id: "p1", ref: "PAY-10001", accountName: "Boutique Espoir", plan: "Pro", duration: "Mensuel", amount: 5000, moyen: "Mobile Money", status: "Réussi", date: "23 déc. 2026, 14:30" },
      { id: "p2", ref: "PAY-10002", accountName: "Quincaillerie Excellence", plan: "Pro", duration: "Mensuel", amount: 5000, moyen: "Carte bancaire", status: "En attente", date: "23 déc. 2026, 13:47" },
    ];
  },
  extendTrial: (id: string, jours: number) => {
    return { success: true, message: `Essai prolongé de ${jours} jours.` };
  }
};
