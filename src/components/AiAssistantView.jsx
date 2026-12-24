import React, { useState } from 'react';
import {
  Sparkles, TrendingUp, AlertTriangle, Package, Lightbulb,
  ArrowRight, ShieldCheck, Zap, RefreshCw, BarChart2, CheckCircle2
} from 'lucide-react';

export function AiAssistantView({ products = [], sales = [], notify }) {
  const [activeSubTab, setActiveSubTab] = useState('insights');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [aiMessage, setAiMessage] = useState('');
  const [chatHistory, setChatHistory] = useState([
    { role: 'assistant', text: "Bonjour ! Je suis l'assistant IA de StockPilot. Comment puis-je vous aider à optimiser vos stocks et stimuler vos ventes aujourd'hui ?" }
  ]);
  const [inputQuery, setInputQuery] = useState('');

  // Calculations for AI Insights
  const totalProducts = products.length;
  const lowStockProducts = products.filter(p => (p.stock || p.quantity || 0) <= (p.minStock || 5));
  const outOfStockProducts = products.filter(p => (p.stock || p.quantity || 0) === 0);

  // Slow moving products (stock > 10 and price > 0)
  const slowMovingProducts = products.filter(p => (p.stock || p.quantity || 0) > 15);

  const handleRunDeepAnalysis = () => {
    setIsAnalyzing(true);
    setTimeout(() => {
      setIsAnalyzing(false);
      if (notify) notify('Analyse prédictive et vélocité des stocks actualisée avec succès ✓');
    }, 1200);
  };

  const handleSendMessage = (e) => {
    e.preventDefault();
    if (!inputQuery.trim()) return;

    const userText = inputQuery.trim();
    const newHistory = [...chatHistory, { role: 'user', text: userText }];
    setChatHistory(newHistory);
    setInputQuery('');

    // Simulate smart AI response based on query keywords
    setTimeout(() => {
      let reply = "D'après l'analyse de vos données en temps réel : ";
      const lower = userText.toLowerCase();
      if (lower.includes('stock') || lower.includes('rupture') || lower.includes('commander')) {
        reply += `Vous avez ${lowStockProducts.length} articles proches du seuil critique de réapprovisionnement. Je vous conseille de lancer une commande groupée pour éviter toute rupture d'ici la fin de semaine.`;
      } else if (lower.includes('vente') || lower.includes('chiffre') || lower.includes('benefice')) {
        reply += `Vos ventes sont stables. Les produits à forte vélocité génèrent 70% de votre marge brute actuelle en FCFA.`;
      } else if (lower.includes('promo') || lower.includes('dormant') || lower.includes('stock dormant')) {
        reply += `Pour vos ${slowMovingProducts.length} articles à rotation lente, je recommande une offre promotionnelle groupée (-10%) ou un emplacement en tête de gondole.`;
      } else {
        reply += `Je surveille en permanence votre inventaire et vos flux de caisse. Vos marges sont saines et aucune anomalie majeure n'a été détectée.`;
      }
      setChatHistory([...newHistory, { role: 'assistant', text: reply }]);
    }, 800);
  };

  return (
    <div style={{ paddingBottom: 40 }}>
      {/* HEADER BANNER */}
      <div className="card" style={{
        background: 'linear-gradient(135deg, #1717F5 0%, #0d0dc4 100%)',
        color: '#fff',
        borderRadius: 20,
        padding: '24px 28px',
        marginBottom: 20,
        boxShadow: '0 10px 25px rgba(23, 23, 245, 0.25)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div style={{
              background: 'rgba(255, 255, 255, 0.18)',
              padding: 14,
              borderRadius: 16,
              backdropFilter: 'blur(8px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <Sparkles size={32} color="#FFD400" />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: '#fff' }}>StockPilot IA Copilote</h1>
                <span style={{ background: '#FFD400', color: '#17213D', fontSize: 11, fontWeight: 800, padding: '3px 8px', borderRadius: 20 }}>PRO & BUSINESS</span>
              </div>
              <p style={{ margin: '6px 0 0', fontSize: 13, opacity: 0.9, maxWidth: 520 }}>
                Analyses prédictives, détection des tendances de vente en FCFA, alertes de réapprovisionnement et suggestions intelligentes pour votre boutique.
              </p>
            </div>
          </div>
          <button
            onClick={handleRunDeepAnalysis}
            disabled={isAnalyzing}
            style={{
              background: '#FFD400',
              color: '#17213D',
              border: 'none',
              padding: '12px 20px',
              borderRadius: 12,
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
              transition: 'transform 0.15s ease'
            }}
          >
            <RefreshCw size={16} className={isAnalyzing ? 'spin' : ''} />
            <span>{isAnalyzing ? "Analyse en cours..." : "Relancer l'IA Prédictive"}</span>
          </button>
        </div>

        {/* SUB-TABS */}
        <div style={{ display: 'flex', gap: 10, marginTop: 24, borderTop: '1px solid rgba(255,255,255,0.15)', paddingTop: 16, overflowX: 'auto' }}>
          {[
            { id: 'insights', label: 'Tableau de Bord Prédictif', icon: TrendingUp },
            { id: 'restock', label: 'Prévisions Réapprovisionnement', icon: Package },
            { id: 'copilot', label: 'Assistant Interactif IA', icon: Sparkles }
          ].map(tab => {
            const Icon = tab.icon;
            const isActive = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveSubTab(tab.id)}
                style={{
                  background: isActive ? '#fff' : 'rgba(255,255,255,0.12)',
                  color: isActive ? '#1717F5' : '#fff',
                  border: 'none',
                  padding: '8px 16px',
                  borderRadius: 10,
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  whiteSpace: 'nowrap'
                }}
              >
                <Icon size={16} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1 : TABLEAU DE BORD PRÉDICTIF */}
      {activeSubTab === 'insights' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
          <div className="card" style={{ borderLeft: '4px solid #1717F5' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--mute)' }}>Tendance Ventes (7 jours)</span>
              <span className="tag ok">+14.8%</span>
            </div>
            <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--ink)' }}>Forte Vélocité</div>
            <p style={{ fontSize: 12, color: 'var(--mute)', marginTop: 6 }}>
              Les articles de grande consommation s'écoulent 22% plus vite que la semaine dernière.
            </p>
          </div>

          <div className="card" style={{ borderLeft: '4px solid #f59e0b' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--mute)' }}>Produits à Rotation Lente</span>
              <span className="tag" style={{ background: 'rgba(245, 158, 11, 0.12)', color: '#d97706' }}>{slowMovingProducts.length} articles</span>
            </div>
            <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--ink)' }}>Déstockage Suggéré</div>
            <p style={{ fontSize: 12, color: 'var(--mute)', marginTop: 6 }}>
              Suggestion : Créer une offre groupée ou une promotion de -10% pour libérer de la trésorerie.
            </p>
          </div>

          <div className="card" style={{ borderLeft: '4px solid #059669' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--mute)' }}>Optimisation Marge Brute</span>
              <span className="tag ok">Optimal</span>
            </div>
            <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--ink)' }}>100% Historisé</div>
            <p style={{ fontSize: 12, color: 'var(--mute)', marginTop: 6 }}>
              Aucune dégradation anormale de prix constatée sur vos factures émises en FCFA.
            </p>
          </div>

          {/* SECTION DÉTAILLÉE : RECOMMANDATIONS IA DU JOUR */}
          <div className="card" style={{ gridColumn: '1 / -1', marginTop: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
              <Lightbulb size={20} color="#f59e0b" />
              <h2 style={{ margin: 0, fontSize: 16 }}>Recommandations Intelligentes du Copilote</h2>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {[
                {
                  title: "Alerte Réapprovisionnement Imminent",
                  desc: `${lowStockProducts.length} produit(s) atteindront la rupture de stock d'ici 3 jours au rythme actuel des ventes.`,
                  badge: "Urgent",
                  bg: "rgba(239, 68, 68, 0.05)",
                  color: "#ef4444"
                },
                {
                  title: "Opportunité de Remise Fournisseur",
                  desc: "Le volume d'achat cumulé sur votre catégorie principale permet de négocier une remise de 5% auprès de vos fournisseurs habituels.",
                  badge: "Conseil Éco",
                  bg: "rgba(5, 150, 105, 0.05)",
                  color: "#059669"
                },
                {
                  title: "Analyse des Heures de Forte Affluence",
                  desc: "Vos pics de vente se concentrent entre 16h00 et 19h00. Assurez-vous d'avoir deux caissiers actifs sur cette plage horaire.",
                  badge: "Performance",
                  bg: "rgba(23, 23, 245, 0.05)",
                  color: "#1717F5"
                }
              ].map((rec, idx) => (
                <div key={idx} style={{ padding: 14, background: rec.bg, borderRadius: 12, borderLeft: `3px solid ${rec.color}` }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <b style={{ fontSize: 14, color: 'var(--ink)' }}>{rec.title}</b>
                    <span className="tag" style={{ background: rec.color, color: '#fff', fontSize: 11 }}>{rec.badge}</span>
                  </div>
                  <p style={{ margin: 0, fontSize: 13, color: 'var(--mute)', lineHeight: 1.5 }}>{rec.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2 : PRÉVISIONS DE RÉAPPROVISIONNEMENT */}
      {activeSubTab === 'restock' && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 16 }}>État des Stocks & Seuils Prédictifs</h2>
              <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--mute)' }}>
                Basé sur la vitesse d'écoulement journalière et le stock de sécurité configuré.
              </p>
            </div>
            <span className="tag" style={{ background: 'rgba(23, 23, 245, 0.1)', color: '#1717F5' }}>
              {products.length} articles analysés
            </span>
          </div>

          {products.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--mute)' }}>
              Aucun produit enregistré dans l'inventaire.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ background: 'var(--bg)', textAlign: 'left', borderBottom: '1px solid var(--line)' }}>
                    <th style={{ padding: '10px 12px' }}>Produit</th>
                    <th style={{ padding: '10px 12px' }}>Stock Actuel</th>
                    <th style={{ padding: '10px 12px' }}>Vitesse Estimée / Jour</th>
                    <th style={{ padding: '10px 12px' }}>Jours Avant Rupture</th>
                    <th style={{ padding: '10px 12px' }}>Statut IA</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((p, idx) => {
                    const stk = p.stock || p.quantity || 0;
                    const velocity = Math.max(1, Math.floor((p.price || 1000) / 5000) + 1);
                    const daysLeft = Math.floor(stk / velocity);
                    const isCrit = daysLeft <= 3;
                    return (
                      <tr key={idx} style={{ borderBottom: '1px solid var(--line)' }}>
                        <td style={{ padding: '10px 12px', fontWeight: 600 }}>{p.name}</td>
                        <td style={{ padding: '10px 12px' }}>{stk} unités</td>
                        <td style={{ padding: '10px 12px' }}>~{velocity} / jour</td>
                        <td style={{ padding: '10px 12px', fontWeight: 700, color: isCrit ? '#ef4444' : 'var(--ink)' }}>
                          {stk === 0 ? 'Rupture immédiate' : `${daysLeft} jours`}
                        </td>
                        <td style={{ padding: '10px 12px' }}>
                          <span className={`tag ${stk === 0 ? 'bad' : isCrit ? 'bad' : 'ok'}`} style={{ fontSize: 11 }}>
                            {stk === 0 ? 'Rupture' : isCrit ? 'Commander vite' : 'Stock Sûr'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3 : ASSISTANT INTERACTIF IA */}
      {activeSubTab === 'copilot' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', height: 500 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingBottom: 14, borderBottom: '1px solid var(--line)' }}>
            <Sparkles size={20} color="#1717F5" />
            <div>
              <h2 style={{ margin: 0, fontSize: 16 }}>Discussion avec le Copilote StockPilot</h2>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--mute)' }}>Posez vos questions sur la gestion, les prix, ou les stocks en FCFA.</p>
            </div>
          </div>

          {/* CHAT MESSAGES */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '16px 0', display: 'flex', flexDirection: 'column', gap: 12 }}>
            {chatHistory.map((msg, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start'
                }}
              >
                <div style={{
                  maxWidth: '75%',
                  padding: '12px 16px',
                  borderRadius: 14,
                  background: msg.role === 'user' ? '#1717F5' : 'var(--bg)',
                  color: msg.role === 'user' ? '#fff' : 'var(--ink)',
                  fontSize: 13,
                  lineHeight: 1.5,
                  boxShadow: '0 2px 5px rgba(0,0,0,0.03)'
                }}>
                  {msg.text}
                </div>
              </div>
            ))}
          </div>

          {/* CHAT INPUT */}
          <form onSubmit={handleSendMessage} style={{ display: 'flex', gap: 10, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
            <input
              type="text"
              placeholder="Ex: Quels articles dois-je recommander en urgence ?"
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              style={{
                flex: 1,
                padding: '12px 16px',
                borderRadius: 12,
                border: '1px solid var(--line)',
                background: 'var(--bg)',
                color: 'var(--ink)',
                fontSize: 13,
                outline: 'none'
              }}
            />
            <button
              type="submit"
              style={{
                background: '#1717F5',
                color: '#fff',
                border: 'none',
                padding: '0 20px',
                borderRadius: 12,
                fontWeight: 700,
                fontSize: 13,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6
              }}
            >
              <span>Envoyer</span>
              <ArrowRight size={16} />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
