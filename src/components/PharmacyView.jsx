import React, { useState, useMemo } from 'react';
import {
  Activity,
  FileText,
  FlaskConical,
  Calendar,
  AlertCircle,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Search,
  Plus,
  Filter,
  ArrowRight,
  ShieldCheck,
  User,
  Stethoscope,
  ClipboardList
} from 'lucide-react';

export function PharmacyView({ products = [], sales = [], notify }) {
  const [activeTab, setActiveTab] = useState('inventory');
  const [searchQuery, setSearchQuery] = useState('');

  // Mock data for pharmacy specific items if not provided by backend yet
  // In a real implementation, these would come from supabase product_lots and sales tables
  const pharmacyProducts = useMemo(() => {
    return products.filter(p => p.category?.toLowerCase().includes('pharm') || p.is_pharmacy);
  }, [products]);

  // Mock Lots Data
  const [lots, setLots] = useState([
    { id: '1', product_name: 'Paracétamol 500mg', lot_number: 'LOT-2024-001', expiry_date: '2024-05-20', quantity: 150, status: 'warning' },
    { id: '2', product_name: 'Amoxicilline 1g', lot_number: 'LOT-2023-088', expiry_date: '2023-12-15', quantity: 45, status: 'expired' },
    { id: '3', product_name: 'Ibuprofène 400mg', lot_number: 'LOT-2025-012', expiry_date: '2025-10-30', quantity: 200, status: 'ok' },
    { id: '4', product_name: 'Sirop Toux Enfant', lot_number: 'LOT-2024-005', expiry_date: '2024-02-10', quantity: 12, status: 'urgent' },
  ]);

  // Mock Prescription Data
  const prescriptions = [
    { id: 'P001', date: '2023-11-22', patient: 'Koffi Mensah', doctor: 'Dr. Lawson', medication: 'Amoxicilline 1g', status: 'validé' },
    { id: 'P002', date: '2023-11-23', patient: 'Abla Soklo', doctor: 'Dr. Azanleko', medication: 'Doliprane 1000mg', status: 'validé' },
  ];

  const stats = {
    expired: lots.filter(l => l.status === 'expired').length,
    urgent: lots.filter(l => l.status === 'urgent').length,
    warning: lots.filter(l => l.status === 'warning').length,
  };

  const fmt = (n) => Number(n || 0).toLocaleString('fr-FR');

  return (
    <div style={{ paddingBottom: 60 }}>
      {/* HEADER */}
      <div className="card" style={{
        background: 'linear-gradient(135deg, #1717F5 0%, #0d0dc4 100%)',
        color: '#fff',
        borderRadius: 20,
        padding: '24px 28px',
        marginBottom: 20,
        boxShadow: '0 10px 25px rgba(23, 23, 245, 0.2) '
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div style={{
              background: 'rgba(255, 255, 255, 0.15)',
              padding: 14,
              borderRadius: 16,
              backdropFilter: 'blur(8px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <FlaskConical size={32} color="#FFD400" />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: '#fff' }}>Module Pharmacie</h1>
              <p style={{ margin: '6px 0 0', fontSize: 13, opacity: 0.9 }}>
                Gestion des péremptions, numéros de lots et traçabilité des ordonnances.
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button style={{ background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)', color: '#fff', padding: '10px 18px', borderRadius: 12, fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
              <ClipboardList size={16} />
              Registre
            </button>
            <button style={{ background: '#FFD400', border: 'none', color: '#17213D', padding: '10px 18px', borderRadius: 12, fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Plus size={16} />
              Nouveau Lot
            </button>
          </div>
        </div>
      </div>

      {/* QUICK STATS */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16, marginBottom: 24 }}>
        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 16, padding: 20 }}>
          <div style={{ background: '#FEE2E2', color: '#B91C1C', padding: 12, borderRadius: 12 }}>
            <AlertCircle size={24} />
          </div>
          <div>
            <div style={{ fontSize: 24, fontWeight: 800, color: '#17213D' }}>{stats.expired}</div>
            <div style={{ fontSize: 13, color: '#667085' }}>Lots périmés</div>
          </div>
        </div>
        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 16, padding: 20 }}>
          <div style={{ background: '#FEF3C7', color: '#B45309', padding: 12, borderRadius: 12 }}>
            <Clock size={24} />
          </div>
          <div>
            <div style={{ fontSize: 24, fontWeight: 800, color: '#17213D' }}>{stats.urgent}</div>
            <div style={{ fontSize: 13, color: '#667085' }}>Péremption imminente</div>
          </div>
        </div>
        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 16, padding: 20 }}>
          <div style={{ background: '#DBEAFE', color: '#1E40AF', padding: 12, borderRadius: 12 }}>
            <ShieldCheck size={24} />
          </div>
          <div>
            <div style={{ fontSize: 24, fontWeight: 800, color: '#17213D' }}>{prescriptions.length}</div>
            <div style={{ fontSize: 13, color: '#667085' }}>Ordonnances traitées</div>
          </div>
        </div>
      </div>

      {/* TABS */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 20, background: '#EEF2FC', padding: 4, borderRadius: 14, width: 'fit-content' }}>
        <button
          onClick={() => setActiveTab('inventory')}
          style={{
            padding: '10px 20px', borderRadius: 10, fontSize: 13, fontWeight: 600, border: 'none',
            background: activeTab === 'inventory' ? '#fff' : 'transparent',
            color: activeTab === 'inventory' ? '#1717F5' : '#667085',
            boxShadow: activeTab === 'inventory' ? '0 4px 12px rgba(0,0,0,0.05)' : 'none'
          }}
        >
          Lots & Péremptions
        </button>
        <button
          onClick={() => setActiveTab('prescriptions')}
          style={{
            padding: '10px 20px', borderRadius: 10, fontSize: 13, fontWeight: 600, border: 'none',
            background: activeTab === 'prescriptions' ? '#fff' : 'transparent',
            color: activeTab === 'prescriptions' ? '#1717F5' : '#667085',
            boxShadow: activeTab === 'prescriptions' ? '0 4px 12px rgba(0,0,0,0.05)' : 'none'
          }}
        >
          Suivi Ordonnances
        </button>
      </div>

      {activeTab === 'inventory' ? (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: 20, borderBottom: '1px solid #EEF2FC', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>État des stocks par lot</h3>
            <div style={{ display: 'flex', gap: 10 }}>
              <div style={{ position: 'relative' }}>
                <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#667085' }} />
                <input
                  type="text"
                  placeholder="Rechercher un lot..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{ padding: '8px 12px 8px 36px', borderRadius: 10, border: '1px solid #D0D5DD', fontSize: 13, width: 220 }}
                />
              </div>
            </div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#F9FAFB', borderBottom: '1px solid #EEF2FC' }}>
                  <th style={{ textAlign: 'left', padding: '14px 20px', fontSize: 12, color: '#667085', fontWeight: 600 }}>PRODUIT</th>
                  <th style={{ textAlign: 'left', padding: '14px 20px', fontSize: 12, color: '#667085', fontWeight: 600 }}>N° LOT</th>
                  <th style={{ textAlign: 'left', padding: '14px 20px', fontSize: 12, color: '#667085', fontWeight: 600 }}>PÉREMPTION</th>
                  <th style={{ textAlign: 'left', padding: '14px 20px', fontSize: 12, color: '#667085', fontWeight: 600 }}>STOCK</th>
                  <th style={{ textAlign: 'left', padding: '14px 20px', fontSize: 12, color: '#667085', fontWeight: 600 }}>STATUT</th>
                </tr>
              </thead>
              <tbody>
                {lots.map((lot) => (
                  <tr key={lot.id} style={{ borderBottom: '1px solid #F2F4F7' }}>
                    <td style={{ padding: '14px 20px', fontSize: 14, fontWeight: 600, color: '#17213D' }}>{lot.product_name}</td>
                    <td style={{ padding: '14px 20px', fontSize: 13, color: '#667085' }}><code>{lot.lot_number}</code></td>
                    <td style={{ padding: '14px 20px', fontSize: 13, color: lot.status === 'expired' || lot.status === 'urgent' ? '#B91C1C' : '#667085', fontWeight: lot.status === 'expired' ? 700 : 400 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Calendar size={14} />
                        {new Date(lot.expiry_date).toLocaleDateString('fr-FR', { month: 'short', year: 'numeric', day: 'numeric' })}
                      </div>
                    </td>
                    <td style={{ padding: '14px 20px', fontSize: 14, fontWeight: 700 }}>{fmt(lot.quantity)}</td>
                    <td style={{ padding: '14px 20px' }}>
                      {lot.status === 'expired' && <span style={{ background: '#FEE2E2', color: '#B91C1C', padding: '4px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700 }}>PÉRIMÉ</span>}
                      {lot.status === 'urgent' && <span style={{ background: '#FEF3C7', color: '#B45309', padding: '4px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700 }}>URGENT</span>}
                      {lot.status === 'warning' && <span style={{ background: '#FFF7ED', color: '#C2410C', padding: '4px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700 }}>À SURVEILLER</span>}
                      {lot.status === 'ok' && <span style={{ background: '#DCFCE7', color: '#15803D', padding: '4px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700 }}>CONFORME</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="card" style={{ padding: 24 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Registre des Ordonnances</h3>
            <button className="pri" style={{ padding: '8px 16px', borderRadius: 10, fontSize: 13, fontWeight: 600 }}>Exporter le registre</button>
          </div>
          <div style={{ display: 'grid', gap: 12 }}>
            {prescriptions.map((p) => (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 16, background: '#F9FAFB', borderRadius: 16, border: '1px solid #EEF2FC' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                  <div style={{ background: '#fff', padding: 10, borderRadius: 12, border: '1px solid #EEF2FC' }}>
                    <User size={20} color="#1717F5" />
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 15, color: '#17213D' }}>{p.patient}</div>
                    <div style={{ fontSize: 12, color: '#667085', display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Stethoscope size={12} /> {p.doctor} • <Calendar size={12} /> {new Date(p.date).toLocaleDateString('fr-FR')}
                    </div>
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 600, fontSize: 14, color: '#17213D' }}>{p.medication}</div>
                  <div style={{ fontSize: 11, color: '#15803D', fontWeight: 700 }}>{p.status.toUpperCase()}</div>
                </div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 24, padding: 20, background: '#EEF2FC', borderRadius: 16, display: 'flex', alignItems: 'center', gap: 16 }}>
            <AlertTriangle color="#1717F5" size={24} />
            <p style={{ margin: 0, fontSize: 13, color: '#17213D', lineHeight: 1.5 }}>
              <strong>Note de conformité :</strong> Selon la réglementation en vigueur au Togo, les médicaments de la liste I et II ne peuvent être délivrés que sur présentation d'une ordonnance originale datée et signée.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
