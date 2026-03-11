import { Component, OnInit, signal, computed, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

// Firebase Imports
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged, User, signInWithCustomToken } from 'firebase/auth';
import { getFirestore, collection, onSnapshot, doc, setDoc, deleteDoc, query } from 'firebase/firestore';

// ============================================================================
// VERCEL YAYINI İÇİN FIREBASE AYARLARI (KENDİ BİLGİLERİNİZİ BURAYA GİRİN)
// ============================================================================
const KENDI_FIREBASE_AYARLARIM = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};
// ============================================================================

declare const __firebase_config: any;
declare const __app_id: any;
declare const __initial_auth_token: any;

const getFirebaseConfig = () => {
  if (typeof __firebase_config !== 'undefined' && __firebase_config) {
    return JSON.parse(__firebase_config);
  }
  return KENDI_FIREBASE_AYARLARIM;
};
const appId = typeof __app_id !== 'undefined' ? __app_id : 'akyavas-hts';

// --- VERİ MODELLERİ ---
interface FinansalIslem {
  id: number;
  tarih: string;
  tur: 'Vekalet Ücreti' | 'Masraf Avansı (Giriş)' | 'Masraf Harcaması (Çıkış)';
  tutar: number;
  aciklama: string;
}

interface EvrakBaglantisi {
  id: number;
  isim: string;
  url: string;
  tarih: string;
}

interface DosyaNumarasi {
  tur: string;
  no: string;
}

interface DavaDosyasi {
  id: number;
  dosyaNo: string;
  muvekkil: string;     
  muvekkilId?: number;  
  karsiTaraf: string;
  mahkeme: string;
  konu: string;
  durum: 'Derdest' | 'Kapalı' | 'İstinaf/Temyiz';
  istinafMahkemesi?: string; 
  durusmaTarihi?: string;
  notlar?: string;
  vekaletUcreti?: number; 
  finansalIslemler?: FinansalIslem[];
  evraklar?: EvrakBaglantisi[];
  dosyaNumaralari?: DosyaNumarasi[];
}

interface Muvekkil {
  id: number;
  adSoyad: string;
  tcKimlik: string;
  telefon: string;
  eposta: string;
  adres: string;
  bankaBilgileri: string;
  eskiVekaletBorcu?: number;
  eskiAvans?: number;
}

type SayfaTipi = 'davalar' | 'muvekkiller' | 'ajanda' | 'detay';
type DetaySekmesi = 'notlar' | 'evraklar';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    @if (!authInitialized || yukleniyor) {
      <div class="flex h-screen w-screen items-center justify-center bg-slate-900 text-white font-sans flex-col gap-4">
         <div class="w-16 h-16 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
         <h2 class="text-xl font-bold tracking-widest uppercase">Akyavaş HTS</h2>
         <p class="text-slate-400 text-sm">Bulut sistemine bağlanıyor...</p>
      </div>
    } @else {
      <div class="flex h-screen bg-slate-50 font-sans overflow-hidden">
        
        <aside class="w-64 bg-slate-900 text-white flex flex-col shadow-2xl z-10 hidden md:flex shrink-0">
          
          <!-- YENİ AKYAVAŞ LOGO ALANI -->
          <div class="p-8 border-b border-slate-800 flex flex-col items-center text-center">
            <div class="w-24 h-24 text-white drop-shadow-xl mb-4">
              <svg viewBox="0 0 100 100" fill="currentColor" class="w-full h-full">
                <!-- Sol üst bacak -->
                <polygon points="45,5 51,5 36,45 30,45" />
                <!-- Sol alt bacak -->
                <polygon points="28,52 34,52 14,95 8,95" />
                <!-- Sağ üst bacak -->
                <polygon points="53,5 59,5 78,50 71,53" />
                <!-- Tokmak Başı -->
                <polygon points="51,56 83,68 78,80 46,68" />
                <!-- Tokmak Sapı -->
                <polygon points="60,70 65,72 50,105 45,103" />
                <!-- Altlık -->
                <rect x="65" y="85" width="25" height="2" />
                <rect x="62" y="89" width="31" height="2" />
                <rect x="59" y="93" width="37" height="3" />
              </svg>
            </div>
            <div class="flex flex-col justify-center">
              <h1 class="text-[20px] font-medium tracking-[0.3em] lowercase leading-none font-mono">akyavaş</h1>
              <p class="text-[12px] tracking-[0.2em] text-slate-400 mt-2 lowercase font-mono">hukuk bürosu</p>
            </div>
          </div>

          <nav class="flex-1 p-4 space-y-2 cursor-pointer overflow-y-auto custom-scrollbar">
            <a (click)="sayfaDegistir('davalar')" [class]="getMenuClass('davalar')" class="flex items-center gap-3 px-4 py-3 rounded-lg transition-all group">
              <svg class="w-5 h-5 group-hover:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"></path></svg>
              <span>Dava Dosyaları</span>
            </a>
            <a (click)="sayfaDegistir('muvekkiller')" [class]="getMenuClass('muvekkiller')" class="flex items-center gap-3 px-4 py-3 rounded-lg transition-all group">
              <svg class="w-5 h-5 group-hover:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"></path></svg>
              <span>Müvekkil Yönetimi</span>
            </a>
            <a (click)="sayfaDegistir('ajanda')" [class]="getMenuClass('ajanda')" class="flex items-center gap-3 px-4 py-3 rounded-lg transition-all group">
              <svg class="w-5 h-5 group-hover:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
              <span>Ajanda</span>
            </a>
          </nav>

          <div class="p-4 border-t border-slate-800">
            <div class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center border border-slate-700">
                <svg class="w-5 h-5 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path></svg>
              </div>
              <div>
                <p class="text-sm font-medium flex items-center gap-1">Bulut Aktif</p>
                <p class="text-[10px] text-slate-400">Verileriniz güvende</p>
              </div>
            </div>
          </div>
        </aside>

        <!-- ANA İÇERİK -->
        <main class="flex-1 flex flex-col h-screen overflow-hidden relative">
          <header class="bg-white border-b border-slate-200 h-16 flex items-center justify-between px-8 shadow-sm flex-shrink-0">
            <h2 class="text-2xl font-bold text-slate-800">
              @switch (aktifSayfa) {
                @case ('davalar') { Dava Dosyaları }
                @case ('muvekkiller') { Müvekkil Yönetimi }
                @case ('ajanda') { Duruşma Takvimi }
                @case ('detay') { Dosya Yönetimi ve Finans }
              }
            </h2>
            
            <div class="flex gap-3">
              @if (aktifSayfa === 'davalar') {
                <button (click)="dosyaFormunuAc()" class="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-lg flex items-center gap-2 shadow-sm transition-colors font-medium">
                  <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6"></path></svg>
                  Yeni Dosya
                </button>
              } @else if (aktifSayfa === 'muvekkiller') {
                <button (click)="muvekkilFormunuAc()" class="bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 rounded-lg flex items-center gap-2 shadow-sm transition-colors font-medium">
                  <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z"></path></svg>
                  Yeni Müvekkil
                </button>
              } @else if (aktifSayfa === 'detay' && seciliDava) {
                <button (click)="dosyaFormunuAc(seciliDava)" class="bg-amber-500 hover:bg-amber-600 text-white px-5 py-2.5 rounded-lg flex items-center gap-2 shadow-sm transition-colors font-medium">
                  <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"></path></svg>
                  Dosyayı Düzenle
                </button>
              }
            </div>
          </header>

          <div class="flex-1 overflow-auto p-8 custom-scrollbar relative">
            @if(islemYapiyor) {
              <div class="absolute top-4 right-8 bg-slate-800 text-white px-4 py-2 rounded-lg shadow-lg flex items-center gap-2 z-50 animate-pulse text-sm">
                <div class="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                Buluta Kaydediliyor...
              </div>
            }

            @switch (aktifSayfa) {
              @case ('davalar') {
                <div class="bg-white p-4 rounded-xl shadow-sm border border-slate-200 mb-6 flex flex-col sm:flex-row gap-4">
                  <div class="flex-1 relative">
                    <div class="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <svg class="w-5 h-5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>
                    </div>
                    <input [(ngModel)]="aramaMetni" type="text" placeholder="Dosya No, Müvekkil veya Mahkeme ara..." class="w-full pl-10 pr-4 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all">
                  </div>
                  <div class="sm:w-64">
                    <select [(ngModel)]="durumFiltresi" class="w-full px-4 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all bg-white font-medium text-slate-700">
                      <option value="Tümü">Tüm Durumlar</option>
                      <option value="Derdest">Derdest Dosyalar</option>
                      <option value="İstinaf/Temyiz">İstinaf/Temyizdekiler</option>
                      <option value="Kapalı">Kapalı Dosyalar</option>
                    </select>
                  </div>
                </div>

                <div class="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                  <div class="overflow-x-auto custom-scrollbar">
                    <table class="w-full text-left border-collapse min-w-max">
                      <thead>
                        <tr class="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-xs font-semibold tracking-wider">
                          <th class="p-5">Dosya Numaraları</th>
                          <th class="p-5">Müvekkil</th>
                          <th class="p-5">Mahkeme / Konu</th>
                          <th class="p-5">Sonraki Duruşma</th>
                          <th class="p-5">Durum</th>
                          <th class="p-5 text-right">İşlemler</th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-slate-100">
                        @for (dava of filtrelenmisDavalar; track dava.id) {
                          <tr class="hover:bg-slate-50 transition-colors group">
                            <td class="p-5">
                              <div class="flex flex-col gap-1.5">
                                @if (dava.dosyaNumaralari && dava.dosyaNumaralari.length > 0) {
                                  @for (num of dava.dosyaNumaralari; track $index) {
                                    <div class="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                                      <span class="text-[9px] font-bold text-slate-400 uppercase bg-slate-100 px-1.5 py-0.5 rounded">{{num.tur}}</span>
                                      <span>{{num.no}}</span>
                                    </div>
                                  }
                                } @else {
                                  <div class="text-xs font-medium text-slate-700">{{dava.dosyaNo}}</div>
                                }
                              </div>
                            </td>
                            <td class="p-5 text-slate-600 font-medium">{{ dava.muvekkil }}</td>
                            <td class="p-5">
                              <div class="text-slate-800 font-medium">{{ dava.mahkeme }}</div>
                              <div class="text-xs text-slate-500 mt-1">{{ dava.konu }}</div>
                            </td>
                            <td class="p-5 text-slate-600">
                               @if(dava.durusmaTarihi) {
                                 <span class="flex items-center gap-2">
                                   <svg class="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
                                   {{ formatTarih(dava.durusmaTarihi) }}
                                 </span>
                               } @else {
                                 <span class="text-slate-400 text-sm">-</span>
                               }
                            </td>
                            <td class="p-5">
                              <span (click)="durumDegistir(dava)" [class]="getDurumClass(dava.durum)" class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border whitespace-nowrap cursor-pointer hover:shadow-md hover:opacity-90 transition-all select-none" title="Durumu Değiştirmek İçin Tıklayın">
                                {{ dava.durum }}
                                <svg class="w-3 h-3 opacity-60" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path></svg>
                              </span>
                            </td>
                            <td class="p-5 text-right">
                              <div class="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                @if (silinecekDavaId === dava.id) {
                                  <span class="text-xs font-medium text-red-500 mr-2">Silinsin mi?</span>
                                  <button (click)="dosyaSil(dava.id)" class="bg-red-500 text-white hover:bg-red-600 p-1.5 rounded transition-colors" title="Evet, Sil">
                                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path></svg>
                                  </button>
                                  <button (click)="silmeIptal()" class="bg-slate-200 text-slate-700 hover:bg-slate-300 p-1.5 rounded transition-colors" title="İptal">
                                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                                  </button>
                                } @else {
                                  <button (click)="detayaGit(dava)" class="text-indigo-500 hover:bg-indigo-50 p-2 rounded-lg transition-colors" title="Detay, Evraklar ve Finans">
                                    <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"></path></svg>
                                  </button>
                                  <button (click)="dosyaFormunuAc(dava)" class="text-amber-500 hover:bg-amber-50 p-2 rounded-lg transition-colors" title="Düzenle">
                                    <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"></path></svg>
                                  </button>
                                  <button (click)="silmeOnayiIste(dava.id, 'dava')" class="text-red-500 hover:bg-red-50 p-2 rounded-lg transition-colors" title="Sil">
                                    <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>
                                  </button>
                                }
                              </div>
                            </td>
                          </tr>
                        } @empty {
                          <tr>
                            <td colspan="6" class="p-10 text-center text-slate-400">
                              <div class="flex flex-col items-center">
                                <svg class="w-12 h-12 mb-3 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path></svg>
                                <p class="text-lg font-medium">Kriterlere uygun dosya bulunamadı.</p>
                                @if(davalar.length === 0) {
                                  <button (click)="dosyaFormunuAc()" class="text-blue-600 hover:underline mt-2 text-sm">İlk dosyanızı ekleyin</button>
                                }
                              </div>
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                </div>
              }

              @case ('muvekkiller') {
                <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                  @for (muvekkil of muvekkiller; track muvekkil.id) {
                    <div class="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden hover:shadow-md transition-all relative group flex flex-col h-full">
                      <div class="absolute top-3 right-3 opacity-0 group-hover:opacity-100 transition-opacity flex gap-1 z-10 bg-white/90 backdrop-blur rounded-lg p-1 shadow-sm">
                         <button (click)="muvekkilFormunuAc(muvekkil)" class="p-1.5 text-amber-500 hover:bg-amber-50 rounded" title="Düzenle">
                            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"></path></svg>
                         </button>
                         @if (silinecekMuvekkilId === muvekkil.id) {
                           <button (click)="muvekkilSil(muvekkil.id)" class="p-1.5 text-white bg-red-500 hover:bg-red-600 rounded">Onayla</button>
                           <button (click)="silmeIptal()" class="p-1.5 text-slate-600 bg-slate-200 hover:bg-slate-300 rounded">İptal</button>
                         } @else {
                           <button (click)="silmeOnayiIste(muvekkil.id, 'muvekkil')" class="p-1.5 text-red-500 hover:bg-red-50 rounded" title="Sil">
                              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>
                           </button>
                         }
                      </div>

                      <div class="p-5 border-b border-slate-100 bg-slate-50 flex items-center gap-4">
                        <div class="w-12 h-12 bg-indigo-100 text-indigo-700 rounded-full flex items-center justify-center font-bold text-xl shadow-inner shrink-0">
                          {{ muvekkil.adSoyad.charAt(0).toUpperCase() }}
                        </div>
                        <div>
                          <h3 class="font-bold text-slate-800 text-lg leading-tight">{{ muvekkil.adSoyad }}</h3>
                          <p class="text-xs text-slate-500 mt-0.5">TC/VKN: {{ muvekkil.tcKimlik || '-' }}</p>
                        </div>
                      </div>

                      <div class="p-5 space-y-3 text-sm flex-1">
                        <div class="flex items-center gap-3 text-slate-600">
                          <svg class="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"></path></svg>
                          <span>{{ muvekkil.telefon || 'Belirtilmedi' }}</span>
                        </div>
                        <div class="flex items-start gap-3 text-slate-600">
                          <svg class="w-4 h-4 text-slate-400 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"></path></svg>
                          <span class="break-all">{{ muvekkil.bankaBilgileri || 'Banka bilgisi girilmedi' }}</span>
                        </div>
                      </div>

                      <div class="bg-indigo-50/50 p-4 border-t border-slate-100">
                        <p class="text-xs font-bold text-indigo-500 uppercase tracking-wider mb-3 text-center border-b border-indigo-100 pb-2">Tüm Dosyaların Özeti</p>
                        <div class="flex justify-between items-center mb-2">
                          <span class="text-sm font-medium text-slate-600">Vekalet Alacağı:</span>
                          <span class="font-bold text-rose-600">{{ formatPara(hesaplaMuvekkilFinans(muvekkil.id).kalanVekaletBorcu) }}</span>
                        </div>
                        <div class="flex justify-between items-center">
                          <span class="text-sm font-medium text-slate-600">Masraf Avansı (Emanet):</span>
                          <span class="font-bold text-emerald-600">{{ formatPara(hesaplaMuvekkilFinans(muvekkil.id).emanetMasrafBakiyesi) }}</span>
                        </div>
                      </div>
                    </div>
                  } @empty {
                    <div class="col-span-full py-16 text-center text-slate-400 bg-white rounded-xl border border-slate-200 border-dashed">
                      <p class="text-lg font-medium text-slate-600">Henüz müvekkil kaydınız bulunmuyor.</p>
                    </div>
                  }
                </div>
              }

              @case ('ajanda') {
                <div class="space-y-6 max-w-4xl mx-auto">
                  <div class="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
                    <h3 class="text-lg font-bold text-slate-800 mb-6 flex items-center gap-2">
                      <svg class="w-6 h-6 text-orange-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
                      Yaklaşan Duruşmalar ve Süreler
                    </h3>
                    <div class="space-y-4">
                      @for (dava of davalar; track dava.id) {
                        @if (dava.durusmaTarihi && dava.durum !== 'Kapalı') {
                          <div class="flex items-start gap-5 p-5 rounded-xl border border-slate-100 shadow-sm hover:shadow-md transition-shadow bg-gradient-to-r from-white to-slate-50 cursor-pointer" (click)="detayaGit(dava)">
                            <div class="text-center min-w-[5rem] bg-blue-50 py-2 rounded-lg border border-blue-100">
                              <div class="text-xs font-bold text-blue-600 uppercase">{{ formatTarihAy(dava.durusmaTarihi) }}</div>
                              <div class="text-3xl font-extrabold text-slate-800 tracking-tighter my-0.5">{{ formatTarihGun(dava.durusmaTarihi) }}</div>
                              <div class="text-xs text-slate-500 font-medium">{{ formatTarihYil(dava.durusmaTarihi) }}</div>
                            </div>
                            <div class="flex-1 pt-1">
                              <h4 class="font-bold text-slate-800 text-lg">{{ dava.dosyaNo }} - {{ dava.muvekkil }}</h4>
                              <p class="text-slate-600 font-medium mt-1">{{ dava.mahkeme }}</p>
                              <p class="text-sm text-slate-500">{{ dava.konu }}</p>
                            </div>
                            <div class="pt-2">
                              <span class="px-4 py-1.5 bg-white border border-slate-200 rounded-full text-xs font-bold shadow-sm text-slate-700 whitespace-nowrap">
                                {{ hesaplaKalanGun(dava.durusmaTarihi) }}
                              </span>
                            </div>
                          </div>
                        }
                      }
                    </div>
                  </div>
                </div>
              }

              @case ('detay') {
                @if (seciliDava) {
                  <div class="space-y-6 max-w-7xl mx-auto pb-10">
                    <div class="flex items-center gap-4">
                      <button (click)="sayfaDegistir('davalar')" class="p-2.5 bg-white rounded-lg shadow-sm border border-slate-200 hover:bg-slate-50 text-slate-600 transition-colors">
                        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18"></path></svg>
                      </button>
                      <h3 class="text-2xl font-bold text-slate-800 tracking-tight">Dosya: {{ seciliDava.dosyaNo }}</h3>
                      <span (click)="durumDegistir(seciliDava)" [class]="getDurumClass(seciliDava.durum)" class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-bold border ml-auto cursor-pointer hover:shadow-md hover:opacity-90 transition-all select-none" title="Durumu Değiştirmek İçin Tıklayın">
                        {{ seciliDava.durum }}
                        <svg class="w-4 h-4 opacity-60" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path></svg>
                      </span>
                    </div>

                    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
                      
                      <!-- Sol Sütun -->
                      <div class="lg:col-span-7 space-y-6">
                        
                        <div class="bg-white p-6 rounded-xl shadow-sm border border-slate-200 grid grid-cols-2 gap-4">
                           <div class="col-span-2 border-b border-slate-100 pb-2 mb-2">
                             <h4 class="font-bold text-slate-800 flex items-center gap-2">
                               <svg class="w-5 h-5 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                               Genel Dosya Bilgileri
                             </h4>
                           </div>
                           <div class="col-span-2 p-3 bg-slate-50 rounded-lg border border-slate-100 mb-2">
                              <p class="text-[10px] text-slate-400 font-bold uppercase tracking-wider mb-2">Dosya Numaraları</p>
                              <div class="flex flex-wrap gap-2">
                                @if (seciliDava.dosyaNumaralari && seciliDava.dosyaNumaralari.length > 0) {
                                  @for (num of seciliDava.dosyaNumaralari; track $index) {
                                     <div class="px-3 py-1.5 bg-white border border-slate-200 rounded flex items-center gap-2 shadow-sm">
                                       <span class="text-[10px] font-black text-slate-400 uppercase">{{num.tur}}</span>
                                       <span class="text-sm font-bold text-slate-800">{{num.no}}</span>
                                     </div>
                                  }
                                } @else {
                                  <div class="px-3 py-1.5 bg-white border border-slate-200 rounded flex items-center gap-2 shadow-sm">
                                    <span class="text-sm font-bold text-slate-800">{{seciliDava.dosyaNo}}</span>
                                  </div>
                                }
                              </div>
                           </div>
                           <div>
                              <p class="text-[10px] text-slate-400 font-bold uppercase tracking-wider mb-0.5">Müvekkil</p>
                              <p class="font-medium text-slate-800">{{ seciliDava.muvekkil }}</p>
                           </div>
                           <div>
                              <p class="text-[10px] text-slate-400 font-bold uppercase tracking-wider mb-0.5">Karşı Taraf</p>
                              <p class="font-medium text-slate-800">{{ seciliDava.karsiTaraf || '-' }}</p>
                           </div>
                           <div class="col-span-2 sm:col-span-1">
                              <p class="text-[10px] text-slate-400 font-bold uppercase tracking-wider mb-0.5">Mahkeme</p>
                              <p class="font-medium text-slate-800">{{ seciliDava.mahkeme }}</p>
                           </div>
                           <div class="col-span-2 sm:col-span-1">
                              <p class="text-[10px] text-slate-400 font-bold uppercase tracking-wider mb-0.5">Konu</p>
                              <p class="font-medium text-slate-800">{{ seciliDava.konu }}</p>
                           </div>
                           
                           @if (seciliDava.durum === 'İstinaf/Temyiz' || seciliDava.istinafMahkemesi) {
                             <div class="col-span-2 p-3 bg-orange-50 rounded-lg border border-orange-100 mt-2">
                                <p class="text-[10px] text-orange-800 font-bold uppercase tracking-wider mb-0.5">İstinaf / Temyiz Mahkemesi</p>
                                <p class="font-medium text-slate-800">{{ seciliDava.istinafMahkemesi || 'Belirtilmedi' }}</p>
                             </div>
                           }

                           <div class="col-span-2 bg-blue-50 p-3 rounded-lg border border-blue-100 mt-2 flex items-center justify-between">
                              <div>
                                <p class="text-xs text-blue-600 font-bold uppercase tracking-wider mb-0.5">Duruşma / Süre</p>
                                <p class="font-bold text-slate-800">
                                  {{ seciliDava.durusmaTarihi ? formatTarih(seciliDava.durusmaTarihi) : 'Tarih Belirlenmedi' }}
                                </p>
                              </div>
                              @if(seciliDava.durusmaTarihi) {
                                <span class="px-3 py-1 bg-white rounded text-xs font-bold shadow-sm text-slate-600 border border-blue-100">
                                  {{ hesaplaKalanGun(seciliDava.durusmaTarihi) }}
                                </span>
                              }
                           </div>
                        </div>

                        <div class="bg-white rounded-xl shadow-sm border border-slate-200 flex flex-col overflow-hidden min-h-[350px]">
                          <div class="flex border-b border-slate-200 bg-slate-50">
                             <button (click)="aktifDetaySekmesi = 'notlar'" [class.border-blue-500]="aktifDetaySekmesi === 'notlar'" [class.text-blue-600]="aktifDetaySekmesi === 'notlar'" [class.border-transparent]="aktifDetaySekmesi !== 'notlar'" [class.text-slate-500]="aktifDetaySekmesi !== 'notlar'" class="flex-1 py-3 font-bold text-sm border-b-2 transition-colors flex items-center justify-center gap-2">
                               <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"></path></svg>
                               Notlar
                             </button>
                             <button (click)="aktifDetaySekmesi = 'evraklar'" [class.border-blue-500]="aktifDetaySekmesi === 'evraklar'" [class.text-blue-600]="aktifDetaySekmesi === 'evraklar'" [class.border-transparent]="aktifDetaySekmesi !== 'evraklar'" [class.text-slate-500]="aktifDetaySekmesi !== 'evraklar'" class="flex-1 py-3 font-bold text-sm border-b-2 transition-colors flex items-center justify-center gap-2">
                               <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"></path></svg>
                               Evrak Bağlantıları
                             </button>
                          </div>

                          <div class="p-5 flex-1 flex flex-col h-full">
                            @if (aktifDetaySekmesi === 'notlar') {
                              <textarea [(ngModel)]="seciliDava.notlar" (blur)="davaKaydetCloud(seciliDava)" placeholder="Duruşma notları, tensip zaptı özetleri, eksik evraklar vb... (Otomatik kaydedilir)" class="w-full h-64 p-4 bg-amber-50/30 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none resize-none text-slate-700 leading-relaxed text-sm"></textarea>
                            }

                            @if (aktifDetaySekmesi === 'evraklar') {
                              <div class="flex flex-col h-full">
                                 <div class="flex gap-2 mb-4">
                                    <input [(ngModel)]="yeniEvrak.isim" type="text" placeholder="Evrak Adı (Örn: Dava Dilekçesi)" class="w-1/3 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none">
                                    <input [(ngModel)]="yeniEvrak.url" (keyup.enter)="evrakEkle()" type="text" placeholder="Bağlantı URL (Google Drive, UYAP vb.)" class="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none">
                                    <button (click)="evrakEkle()" class="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors shadow-sm shrink-0">
                                      Ekle
                                    </button>
                                 </div>
                                 
                                 @if(evrakHata) { <p class="text-xs text-red-500 mb-2 font-medium">{{ evrakHata }}</p> }

                                 <div class="flex-1 overflow-y-auto space-y-2 pr-1">
                                    @for (evrak of seciliDava.evraklar; track evrak.id) {
                                      <div class="flex items-center justify-between p-3 bg-white border border-slate-200 rounded-lg shadow-sm hover:border-blue-300 transition-colors group">
                                        <div class="flex items-center gap-3 overflow-hidden">
                                          <div class="w-8 h-8 rounded bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                                            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"></path></svg>
                                          </div>
                                          <div class="truncate">
                                            <p class="font-bold text-sm text-slate-800 truncate">{{ evrak.isim }}</p>
                                            <p class="text-[10px] text-slate-400">{{ formatTarihKisa(evrak.tarih) }} eklendi</p>
                                          </div>
                                        </div>
                                        
                                        <div class="flex items-center gap-2 shrink-0">
                                          <a [href]="guvenliUrl(evrak.url)" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 bg-slate-100 hover:bg-blue-100 hover:text-blue-700 text-slate-600 text-xs font-bold rounded transition-colors flex items-center gap-1">
                                            <span>Aç</span>
                                            <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"></path></svg>
                                          </a>
                                          <button (click)="evrakSil(evrak.id)" class="text-slate-300 hover:text-red-500 p-1 transition-colors opacity-0 group-hover:opacity-100">
                                            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>
                                          </button>
                                        </div>
                                      </div>
                                    } @empty {
                                      <div class="text-center py-10 flex flex-col items-center">
                                        <svg class="w-12 h-12 text-slate-200 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"></path></svg>
                                        <p class="text-sm font-medium text-slate-400">Bu dosyaya ait bağlantı eklenmemiş.</p>
                                      </div>
                                    }
                                 </div>
                              </div>
                            }

                          </div>
                        </div>
                      </div>

                      <!-- Sağ Sütun: DOSYA İÇİ FİNANS -->
                      <div class="lg:col-span-5 space-y-6">
                         <div class="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                           
                           <div class="bg-slate-800 p-4 text-white">
                             <h4 class="font-bold flex items-center gap-2">
                               <svg class="w-5 h-5 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                               Dosya Finans ve Masraf Takibi
                             </h4>
                           </div>

                           <div class="p-5 space-y-5">
                              <div class="grid grid-cols-2 gap-3">
                                <div class="bg-rose-50 border border-rose-100 p-3 rounded-lg relative overflow-hidden group">
                                  <p class="text-[10px] font-bold text-rose-800 uppercase mb-1">Kalan Vekalet Ücreti</p>
                                  <p class="text-lg font-bold text-rose-700">{{ formatPara(getDavaFinans(seciliDava).kalanVekalet) }}</p>
                                  <p class="text-[10px] text-rose-600 mt-1">Anlaşılan: {{ formatPara(seciliDava.vekaletUcreti || 0) }}</p>
                                </div>

                                <div class="bg-emerald-50 border border-emerald-100 p-3 rounded-lg relative overflow-hidden group">
                                  <p class="text-[10px] font-bold text-emerald-800 uppercase mb-1">Emanet Masraf Kasası</p>
                                  <p class="text-lg font-bold text-emerald-700">{{ formatPara(getDavaFinans(seciliDava).emanetBakiye) }}</p>
                                  <p class="text-[10px] text-emerald-600 mt-1">Kalan kullanılabilir avans</p>
                                </div>
                              </div>

                              <div class="bg-slate-50 border border-slate-200 p-4 rounded-lg">
                                 <p class="text-xs font-bold text-slate-700 mb-3 border-b border-slate-200 pb-2">Yeni Finansal İşlem Ekle</p>
                                 
                                 @if (islemHata) {
                                    <div class="text-[10px] bg-red-100 text-red-700 p-2 rounded mb-3 font-medium">{{ islemHata }}</div>
                                 }

                                 <div class="space-y-3">
                                   <div class="grid grid-cols-2 gap-2">
                                     <div>
                                       <label class="block text-[10px] font-bold text-slate-500 mb-0.5">İşlem Türü</label>
                                       <select [(ngModel)]="yeniIslem.tur" class="w-full px-2 py-1.5 text-sm border border-slate-300 rounded focus:ring-1 focus:ring-blue-500 outline-none bg-white">
                                         <option value="Vekalet Ücreti">Vekalet Tahsilatı</option>
                                         <option value="Masraf Avansı (Giriş)">Masraf Avansı (Müvekkilden)</option>
                                         <option value="Masraf Harcaması (Çıkış)">Masraf Çıkışı (Harcama)</option>
                                       </select>
                                     </div>
                                     <div>
                                       <label class="block text-[10px] font-bold text-slate-500 mb-0.5">Tarih</label>
                                       <input [(ngModel)]="yeniIslem.tarih" type="date" class="w-full px-2 py-1.5 text-sm border border-slate-300 rounded focus:ring-1 focus:ring-blue-500 outline-none">
                                     </div>
                                   </div>
                                   
                                   <div class="flex gap-2 items-end">
                                      <div class="w-1/3">
                                        <label class="block text-[10px] font-bold text-slate-500 mb-0.5">Tutar (₺)</label>
                                        <input [(ngModel)]="yeniIslem.tutar" type="number" min="0" placeholder="0.00" class="w-full px-2 py-1.5 text-sm border border-slate-300 rounded focus:ring-1 focus:ring-blue-500 outline-none">
                                      </div>
                                      <div class="flex-1">
                                        <label class="block text-[10px] font-bold text-slate-500 mb-0.5">Açıklama</label>
                                        <input [(ngModel)]="yeniIslem.aciklama" (keyup.enter)="finansalIslemEkle()" type="text" placeholder="Örn: Bilirkişi ücreti..." class="w-full px-2 py-1.5 text-sm border border-slate-300 rounded focus:ring-1 focus:ring-blue-500 outline-none">
                                      </div>
                                      <button (click)="finansalIslemEkle()" class="px-3 py-1.5 bg-slate-800 text-white text-sm font-medium rounded hover:bg-slate-700 transition-colors" title="Ekle">
                                         Ekle
                                      </button>
                                   </div>
                                 </div>
                              </div>

                              <div>
                                 <p class="text-xs font-bold text-slate-500 mb-2 uppercase tracking-wider">İşlem Geçmişi</p>
                                 <div class="max-h-60 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
                                    @for (islem of seciliDava.finansalIslemler; track islem.id) {
                                      <div class="flex flex-col p-2.5 bg-white border border-slate-200 rounded shadow-sm text-sm group relative hover:border-blue-300 transition-colors">
                                        
                                        <div class="flex justify-between items-start mb-1">
                                           <div class="flex items-center gap-2">
                                             @if (islem.tur === 'Vekalet Ücreti') {
                                               <span class="w-2 h-2 rounded-full bg-blue-500" title="Vekalet"></span>
                                             } @else if (islem.tur === 'Masraf Avansı (Giriş)') {
                                               <span class="w-2 h-2 rounded-full bg-emerald-500" title="Avans Giriş"></span>
                                             } @else {
                                               <span class="w-2 h-2 rounded-full bg-orange-500" title="Masraf Çıkış"></span>
                                             }
                                             <span class="font-bold text-slate-700 text-xs">{{ islem.tur }}</span>
                                           </div>
                                           <span [class]="islem.tur === 'Masraf Harcaması (Çıkış)' ? 'text-orange-600' : (islem.tur === 'Vekalet Ücreti' ? 'text-blue-600' : 'text-emerald-600')" class="font-extrabold">
                                             {{ islem.tur === 'Masraf Harcaması (Çıkış)' ? '-' : '+' }}{{ formatPara(islem.tutar) }}
                                           </span>
                                        </div>
                                        
                                        <div class="flex justify-between items-end">
                                          <p class="text-xs text-slate-500">{{ islem.aciklama }}</p>
                                          <div class="flex items-center gap-2">
                                             <span class="text-[10px] text-slate-400 font-medium">{{ formatTarihKisa(islem.tarih) }}</span>
                                             <button (click)="finansalIslemSil(islem.id)" class="text-slate-300 hover:text-red-500 transition-colors p-0.5" title="İşlemi Sil">
                                               <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>
                                             </button>
                                          </div>
                                        </div>

                                      </div>
                                    } @empty {
                                      <div class="text-center py-6 text-xs font-medium text-slate-400 bg-slate-50 rounded border border-slate-100 border-dashed">
                                        Bu dosyaya ait henüz bir finansal işlem girilmemiş.
                                      </div>
                                    }
                                 </div>
                              </div>
                           </div>
                         </div>
                      </div>

                    </div>
                  </div>
                }
              }
            }
          </div>

          <!-- DAVA FORM MODAL -->
          @if (davaFormAcik) {
            <div class="absolute inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
              <div class="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden animate-fade-in-up">
                <div class="bg-slate-50 px-6 py-4 border-b border-slate-100 flex justify-between items-center">
                  <h3 class="text-lg font-bold text-slate-800">
                    {{ formModu === 'ekle' ? 'Yeni Dava Dosyası' : 'Dosyayı Düzenle' }}
                  </h3>
                  <button (click)="davaFormKapat()" class="text-slate-400 hover:text-slate-600 transition-colors">
                    <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                  </button>
                </div>
                
                <div class="p-6 space-y-4 max-h-[70vh] overflow-y-auto custom-scrollbar">
                  @if (formHata) {
                    <div class="p-3 bg-red-50 text-red-600 border border-red-200 rounded-lg text-sm font-medium flex items-center gap-2">
                      <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                      {{ formHata }}
                    </div>
                  }

                  <div class="col-span-2 bg-slate-50 p-4 rounded-xl border border-slate-200">
                    <label class="block text-xs font-bold text-slate-600 uppercase mb-3 flex items-center gap-2">
                      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path></svg>
                      Dosya Numaraları <span class="text-red-500">*</span>
                    </label>
                    <div class="space-y-3">
                      @for(num of islemGorenDava.dosyaNumaralari; track $index) {
                        <div class="flex gap-2 items-center">
                          <select [(ngModel)]="num.tur" class="w-1/3 px-3 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white transition-all text-xs font-bold text-slate-700 shadow-sm">
                            <option value="ESAS">ESAS</option>
                            <option value="KARAR">KARAR</option>
                            <option value="TALİMAT">TALİMAT</option>
                            <option value="DEĞİŞİK İŞ">DEĞİŞİK İŞ</option>
                            <option value="SORUŞTURMA">SORUŞTURMA</option>
                            <option value="HAZIRLIK">HAZIRLIK</option>
                          </select>
                          <input [(ngModel)]="num.no" type="text" placeholder="Numara (Örn: 2024/123)" class="flex-1 px-3 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm font-medium shadow-sm">
                          <button (click)="dosyaNumarasiSil($index)" class="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors" title="Bu Numarayı Sil">
                            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                          </button>
                        </div>
                      }
                    </div>
                    <button (click)="dosyaNumarasiEkle()" class="mt-4 px-3 py-1.5 bg-blue-100 text-blue-700 text-xs font-bold rounded-lg hover:bg-blue-200 transition-colors flex items-center gap-1 shadow-sm">
                       <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6"></path></svg>
                       Numara Ekle
                    </button>
                  </div>

                  <div class="grid grid-cols-1 gap-4">
                    <div>
                      <label class="block text-xs font-bold text-slate-500 uppercase mb-1">Müvekkil <span class="text-red-500">*</span></label>
                      <select [(ngModel)]="islemGorenDava.muvekkilId" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white transition-all">
                        <option [ngValue]="undefined" disabled>Müvekkil Seçiniz</option>
                        @for(m of muvekkiller; track m.id) {
                          <option [ngValue]="m.id">{{ m.adSoyad }}</option>
                        }
                      </select>
                      @if(muvekkiller.length === 0) {
                        <p class="text-[10px] text-red-500 mt-1">Lütfen önce Müvekkil Yönetimi'nden kayıt oluşturun.</p>
                      }
                    </div>
                  </div>

                  <div>
                    <label class="block text-xs font-bold text-slate-500 uppercase mb-1">Karşı Taraf</label>
                    <input [(ngModel)]="islemGorenDava.karsiTaraf" type="text" placeholder="Örn: XYZ Şirketi veya Şahıs" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all">
                  </div>

                  <div>
                    <label class="block text-xs font-bold text-slate-500 uppercase mb-1">Mahkeme ve Konu</label>
                    <div class="flex gap-2">
                      <input [(ngModel)]="islemGorenDava.mahkeme" type="text" placeholder="Örn: İst. 1. Asliye Huk." class="w-3/5 px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all">
                      <input [(ngModel)]="islemGorenDava.konu" type="text" placeholder="İşe İade" class="w-2/5 px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all">
                    </div>
                  </div>
                  
                  <div class="grid grid-cols-2 gap-4">
                    <div>
                      <label class="block text-xs font-bold text-slate-500 uppercase mb-1">Durum</label>
                      <select [(ngModel)]="islemGorenDava.durum" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white">
                        <option value="Derdest">Derdest</option>
                        <option value="İstinaf/Temyiz">İstinaf/Temyiz</option>
                        <option value="Kapalı">Kapalı</option>
                      </select>
                    </div>
                    <div>
                      <label class="block text-xs font-bold text-slate-500 uppercase mb-1">Duruşma Tarihi</label>
                      <input [(ngModel)]="islemGorenDava.durusmaTarihi" type="date" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-slate-700">
                    </div>
                  </div>

                  @if (islemGorenDava.durum === 'İstinaf/Temyiz') {
                    <div class="p-3 bg-orange-50 border border-orange-200 rounded-lg mt-2">
                       <label class="block text-xs font-bold text-orange-800 uppercase mb-1">İstinaf/Temyiz Mahkemesi Bilgisi</label>
                       <input [(ngModel)]="islemGorenDava.istinafMahkemesi" type="text" placeholder="Örn: İstanbul BAM 3. Hukuk Dairesi..." class="w-full px-3 py-2 border border-orange-200 rounded-lg focus:ring-2 focus:ring-orange-500 outline-none transition-all bg-white">
                    </div>
                  }

                  <div class="border-t border-slate-100 pt-3 mt-2">
                     <label class="block text-xs font-bold text-blue-600 uppercase mb-1">Anlaşılan Vekalet Ücreti (₺)</label>
                     <input [(ngModel)]="islemGorenDava.vekaletUcreti" type="number" min="0" placeholder="0.00" class="w-full px-3 py-2 border border-blue-200 bg-blue-50 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all">
                     <p class="text-[10px] text-slate-400 mt-1">Avans ve tahsilat girişleri Dosya Detayı sayfasından yapılmaktadır.</p>
                  </div>

                </div>

                <div class="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-3">
                  <button (click)="davaFormKapat()" class="px-4 py-2 text-slate-600 font-medium hover:bg-slate-200 rounded-lg transition-colors">İptal</button>
                  <button (click)="davaKaydet()" class="px-5 py-2 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700 shadow-md transition-all">Kaydet</button>
                </div>
              </div>
            </div>
          }

          <!-- MÜVEKKİL FORM MODAL -->
          @if (muvekkilFormAcik) {
            <div class="absolute inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
              <div class="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden animate-fade-in-up">
                <div class="bg-indigo-600 px-6 py-4 flex justify-between items-center">
                  <h3 class="text-lg font-bold text-white flex items-center gap-2">
                    <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"></path></svg>
                    {{ formModu === 'ekle' ? 'Yeni Müvekkil Kaydı' : 'Müvekkil Düzenle' }}
                  </h3>
                  <button (click)="muvekkilFormKapat()" class="text-indigo-200 hover:text-white transition-colors">
                    <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                  </button>
                </div>
                
                <div class="p-6 space-y-4 max-h-[75vh] overflow-y-auto custom-scrollbar">
                  @if (formHata) {
                    <div class="p-3 bg-red-50 text-red-600 border border-red-200 rounded-lg text-sm font-medium">{{ formHata }}</div>
                  }

                  <div>
                    <label class="block text-xs font-bold text-slate-500 mb-1">Ad Soyad / Unvan <span class="text-red-500">*</span></label>
                    <input [(ngModel)]="islemGorenMuvekkil.adSoyad" type="text" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none">
                  </div>
                  
                  <div class="grid grid-cols-2 gap-4">
                    <div>
                      <label class="block text-xs font-bold text-slate-500 mb-1">TC Kimlik / VKN</label>
                      <input [(ngModel)]="islemGorenMuvekkil.tcKimlik" type="text" class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none">
                    </div>
                    <div>
                      <label class="block text-xs font-bold text-slate-500 mb-1">Telefon</label>
                      <input [(ngModel)]="islemGorenMuvekkil.telefon" type="text" placeholder="05XX..." class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none">
                    </div>
                  </div>

                  <div>
                    <label class="block text-xs font-bold text-slate-500 mb-1">Banka ve IBAN Bilgisi</label>
                    <input [(ngModel)]="islemGorenMuvekkil.bankaBilgileri" type="text" placeholder="TR..." class="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none">
                  </div>

                  <div class="p-3 bg-indigo-50 border border-indigo-100 rounded-lg mt-4 flex gap-3 items-center">
                    <svg class="w-6 h-6 text-indigo-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                    <p class="text-xs text-indigo-800 leading-tight">Müvekkil finans işlemleri, avans ve tahsilatlar artık sistem verimliliği açısından <strong>Dosya Detayları</strong> sayfasından takip edilmektedir.</p>
                  </div>
                </div>

                <div class="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-3">
                  <button (click)="muvekkilFormKapat()" class="px-4 py-2 text-slate-600 font-medium hover:bg-slate-200 rounded-lg transition-colors">İptal</button>
                  <button (click)="muvekkilKaydet()" class="px-6 py-2 bg-indigo-600 text-white font-medium rounded-lg hover:bg-indigo-700 shadow-md transition-all">Kaydet</button>
                </div>
              </div>
            </div>
          }

        </main>
      </div>
    }
  `,
  styles: [`
    @keyframes fade-in-up {
      from { opacity: 0; transform: translateY(20px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .animate-fade-in-up {
      animation: fade-in-up 0.3s ease-out forwards;
    }
    .custom-scrollbar::-webkit-scrollbar {
      width: 6px;
      height: 6px;
    }
    .custom-scrollbar::-webkit-scrollbar-track {
      background: transparent;
    }
    .custom-scrollbar::-webkit-scrollbar-thumb {
      background-color: #cbd5e1;
      border-radius: 10px;
    }
    .custom-scrollbar::-webkit-scrollbar-thumb:hover {
      background-color: #94a3b8;
    }
  `]
})
export class App implements OnInit {
  // Firebase
  app: any;
  auth: any;
  db: any;
  user: User | null = null;
  authInitialized = false;
  yukleniyor = false;
  islemYapiyor = false;

  // Veriler
  davalar: DavaDosyasi[] = [];
  muvekkiller: Muvekkil[] = [];
  
  // State
  aktifSayfa: SayfaTipi = 'davalar';
  seciliDava: DavaDosyasi | null = null;
  silinecekDavaId: number | null = null;
  silinecekMuvekkilId: number | null = null;
  
  aktifDetaySekmesi: DetaySekmesi = 'notlar';
  yeniEvrak: Partial<EvrakBaglantisi> = {};
  evrakHata: string = '';

  aramaMetni: string = '';
  durumFiltresi: string = 'Tümü';

  // Modallar
  davaFormAcik = false;
  muvekkilFormAcik = false;
  formModu: 'ekle' | 'duzenle' = 'ekle';
  islemGorenDava: Partial<DavaDosyasi> = {};
  islemGorenMuvekkil: Partial<Muvekkil> = {};
  formHata: string = '';
  islemHata: string = '';
  yeniIslem: Partial<FinansalIslem> = { tur: 'Vekalet Ücreti' };

  ngOnInit() {
    this.initFirebase();
  }

  // --- 1. FIREBASE BAŞLATMA VE GİRİŞ ---
  async initFirebase() {
    try {
      const firebaseConfig = getFirebaseConfig();
      this.app = initializeApp(firebaseConfig);
      this.auth = getAuth(this.app);
      this.db = getFirestore(this.app);

      // Auth Listener
      onAuthStateChanged(this.auth, (user: any) => {
        this.user = user;
        this.authInitialized = true;
        if (user) {
          this.verileriDinle(); // Giriş yapınca buluttan verileri çekmeye başla
        } else {
          this.davalar = [];
          this.muvekkiller = [];
        }
      });

      // Otomatik Giriş
      if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
        await signInWithCustomToken(this.auth, __initial_auth_token);
      } else {
        await signInAnonymously(this.auth);
      }
    } catch (error: any) {
      console.error("Firebase başlatma hatası:", error);
      this.authInitialized = true; // Hata olsa bile ekranı aç
    }
  }

  // --- 2. BULUTTAN GERÇEK ZAMANLI VERİ ÇEKME ---
  verileriDinle() {
    if (!this.user) return;
    this.yukleniyor = true;

    // A. Davaları Dinle
    const davalarRef = collection(this.db, 'artifacts', appId, 'users', this.user.uid, 'davalar');
    onSnapshot(davalarRef, (snapshot: any) => {
      const dbDavalar: DavaDosyasi[] = [];
      snapshot.forEach((doc: any) => {
        dbDavalar.push({ id: Number(doc.id), ...doc.data() } as DavaDosyasi);
      });
      // Azalan sırada sırala (En yeni en üstte)
      this.davalar = dbDavalar.sort((a, b) => b.id - a.id);
      
      // Eğer detay sayfası açıksa ve o anki veri bulutta güncellendiyse (başka cihazdan) ekranı tazele
      if (this.seciliDava) {
         const guncelSecili = this.davalar.find(d => d.id === this.seciliDava!.id);
         if (guncelSecili) this.seciliDava = guncelSecili;
      }
      this.yukleniyor = false;
    }, (err: any) => {
      console.error("Dava çekme hatası:", err);
      this.yukleniyor = false;
    });

    // B. Müvekkilleri Dinle
    const muvekkillerRef = collection(this.db, 'artifacts', appId, 'users', this.user.uid, 'muvekkiller');
    onSnapshot(muvekkillerRef, (snapshot: any) => {
      const dbMuvekkiller: Muvekkil[] = [];
      snapshot.forEach((doc: any) => {
        dbMuvekkiller.push({ id: Number(doc.id), ...doc.data() } as Muvekkil);
      });
      this.muvekkiller = dbMuvekkiller.sort((a, b) => b.id - a.id);
    }, (err: any) => console.error("Müvekkil çekme hatası:", err));
  }

  // --- 3. BULUTA KAYDETME METOTLARI ---
  
  // Dava Kaydet (Tekil Doküman)
  async davaKaydetCloud(dava: DavaDosyasi) {
    if (!this.user) return;
    this.islemYapiyor = true;
    try {
      const docRef = doc(this.db, 'artifacts', appId, 'users', this.user.uid, 'davalar', dava.id.toString());
      await setDoc(docRef, dava);
    } catch (e: any) {
      console.error("Kaydetme hatası", e);
    } finally {
      this.islemYapiyor = false;
    }
  }

  async davaSilCloud(id: number) {
    if (!this.user) return;
    try {
      const docRef = doc(this.db, 'artifacts', appId, 'users', this.user.uid, 'davalar', id.toString());
      await deleteDoc(docRef);
    } catch (e: any) { console.error("Silme hatası", e); }
  }

  // Müvekkil Kaydet
  async muvekkilKaydetCloud(muv: Muvekkil) {
    if (!this.user) return;
    this.islemYapiyor = true;
    try {
      const docRef = doc(this.db, 'artifacts', appId, 'users', this.user.uid, 'muvekkiller', muv.id.toString());
      await setDoc(docRef, muv);
    } catch (e: any) { console.error(e); } finally { this.islemYapiyor = false; }
  }

  async muvekkilSilCloud(id: number) {
    if (!this.user) return;
    try {
      const docRef = doc(this.db, 'artifacts', appId, 'users', this.user.uid, 'muvekkiller', id.toString());
      await deleteDoc(docRef);
    } catch (e: any) { console.error(e); }
  }


  // --- ARAYÜZ VE FONKSİYONLAR (Buluta Uyarlandı) ---

  sayfaDegistir(sayfa: SayfaTipi) {
    this.aktifSayfa = sayfa;
    if (sayfa !== 'detay') this.seciliDava = null;
  }

  detayaGit(dava: DavaDosyasi) {
    this.seciliDava = dava;
    this.aktifSayfa = 'detay';
    this.aktifDetaySekmesi = 'notlar';
    this.yeniIslem = { tur: 'Vekalet Ücreti', tarih: new Date().toISOString().split('T')[0] };
    this.yeniEvrak = {};
    this.evrakHata = '';
  }

  getMenuClass(sayfa: SayfaTipi): string {
    const baseClass = "flex items-center gap-3 px-4 py-3 rounded-lg transition-all group cursor-pointer ";
    if (this.aktifSayfa === sayfa || (sayfa === 'davalar' && this.aktifSayfa === 'detay')) {
      return baseClass + "bg-blue-600 text-white shadow-md";
    }
    return baseClass + "text-slate-400 hover:bg-slate-800 hover:text-white";
  }

  get filtrelenmisDavalar() {
    return this.davalar.filter(dava => {
      const arama = this.aramaMetni.toLowerCase();
      const aramaDurumu = 
        dava.dosyaNo.toLowerCase().includes(arama) || 
        dava.muvekkil.toLowerCase().includes(arama) ||
        dava.mahkeme.toLowerCase().includes(arama);
      
      const durumEslesmesi = this.durumFiltresi === 'Tümü' || dava.durum === this.durumFiltresi;
      return aramaDurumu && durumEslesmesi;
    });
  }

  // --- DAVA İŞLEMLERİ (Bulut) ---
  dosyaFormunuAc(dava?: DavaDosyasi) {
    this.formHata = '';
    if (dava) {
      this.formModu = 'duzenle';
      this.islemGorenDava = { ...dava };
      // Eski kayıtlarda numara dizisi yoksa otomatik oluştur (Geriye dönük uyumluluk)
      if (!this.islemGorenDava.dosyaNumaralari || this.islemGorenDava.dosyaNumaralari.length === 0) {
        this.islemGorenDava.dosyaNumaralari = [
          { tur: 'ESAS', no: this.islemGorenDava.dosyaNo || '' },
          { tur: 'KARAR', no: '' }
        ];
      }
    } else {
      this.formModu = 'ekle';
      this.islemGorenDava = { 
        durum: 'Derdest', 
        muvekkilId: undefined,
        dosyaNumaralari: [
          { tur: 'ESAS', no: '' },
          { tur: 'KARAR', no: '' }
        ]
      };
    }
    this.davaFormAcik = true;
  }

  dosyaNumarasiEkle() {
    if (!this.islemGorenDava.dosyaNumaralari) this.islemGorenDava.dosyaNumaralari = [];
    this.islemGorenDava.dosyaNumaralari.push({ tur: 'ESAS', no: '' });
  }

  dosyaNumarasiSil(index: number) {
    if (this.islemGorenDava.dosyaNumaralari) {
      this.islemGorenDava.dosyaNumaralari.splice(index, 1);
    }
  }

  davaFormKapat() {
    this.davaFormAcik = false;
    this.islemGorenDava = {};
  }

  davaKaydet() {
    const gecerliNumaralar = (this.islemGorenDava.dosyaNumaralari || []).filter(n => n.no && n.no.trim() !== '');

    if (gecerliNumaralar.length === 0 || !this.islemGorenDava.muvekkilId) {
      this.formHata = "En az bir Dosya Numarası ve Müvekkil seçimi zorunludur."; return;
    }
    
    if (this.islemGorenDava.durum !== 'İstinaf/Temyiz') {
      this.islemGorenDava.istinafMahkemesi = undefined;
    }
    const secilenMuvekkil = this.muvekkiller.find(m => m.id === this.islemGorenDava.muvekkilId);

    // Listelerde ve aramalarda kolaylık olması için ana dosya numarasını metin olarak birleştiriyoruz
    const anaDosyaNoStr = gecerliNumaralar.map(n => `${n.tur}: ${n.no}`).join(' | ');

    if (this.formModu === 'ekle') {
      const yeniKayit: DavaDosyasi = {
        id: Date.now(),
        dosyaNo: anaDosyaNoStr,
        dosyaNumaralari: gecerliNumaralar,
        muvekkilId: secilenMuvekkil!.id,
        muvekkil: secilenMuvekkil!.adSoyad,
        karsiTaraf: this.islemGorenDava.karsiTaraf || '-',
        mahkeme: this.islemGorenDava.mahkeme || 'Belirtilmedi',
        konu: this.islemGorenDava.konu || 'Genel',
        durum: this.islemGorenDava.durum as any,
        istinafMahkemesi: this.islemGorenDava.istinafMahkemesi,
        durusmaTarihi: this.islemGorenDava.durusmaTarihi,
        vekaletUcreti: this.islemGorenDava.vekaletUcreti || 0,
        notlar: '',
        finansalIslemler: [],
        evraklar: []
      };
      this.davaKaydetCloud(yeniKayit);
    } else {
      const guncellenecek = { 
        ...this.islemGorenDava, 
        dosyaNo: anaDosyaNoStr,
        dosyaNumaralari: gecerliNumaralar,
        muvekkil: secilenMuvekkil!.adSoyad 
      } as DavaDosyasi;
      this.davaKaydetCloud(guncellenecek);
    }
    this.davaFormKapat();
  }

  durumDegistir(dava: DavaDosyasi) {
    const kopya = {...dava}; 
    if (kopya.durum === 'Derdest') kopya.durum = 'İstinaf/Temyiz';
    else if (kopya.durum === 'İstinaf/Temyiz') { kopya.durum = 'Kapalı'; kopya.istinafMahkemesi = undefined; }
    else kopya.durum = 'Derdest';
    this.davaKaydetCloud(kopya);
  }

  dosyaSil(id: number) {
    this.davaSilCloud(id);
    this.silinecekDavaId = null;
  }

  // --- MÜVEKKİL İŞLEMLERİ (Bulut) ---
  muvekkilFormunuAc(muvekkil?: Muvekkil) {
    this.formHata = '';
    if (muvekkil) {
      this.formModu = 'duzenle';
      this.islemGorenMuvekkil = { ...muvekkil };
    } else {
      this.formModu = 'ekle';
      this.islemGorenMuvekkil = {};
    }
    this.muvekkilFormAcik = true;
  }

  muvekkilFormKapat() {
    this.muvekkilFormAcik = false;
    this.islemGorenMuvekkil = {};
  }

  muvekkilKaydet() {
    if (!this.islemGorenMuvekkil.adSoyad) {
      this.formHata = "Müvekkil Ad/Soyad alanı zorunludur."; return;
    }
    if (this.formModu === 'ekle') {
      const yeni: Muvekkil = {
        id: Date.now(),
        adSoyad: this.islemGorenMuvekkil.adSoyad,
        tcKimlik: this.islemGorenMuvekkil.tcKimlik || '',
        telefon: this.islemGorenMuvekkil.telefon || '',
        eposta: this.islemGorenMuvekkil.eposta || '',
        adres: this.islemGorenMuvekkil.adres || '',
        bankaBilgileri: this.islemGorenMuvekkil.bankaBilgileri || ''
      };
      this.muvekkilKaydetCloud(yeni);
    } else {
      this.muvekkilKaydetCloud(this.islemGorenMuvekkil as Muvekkil);
      this.davalar.forEach(d => {
         if(d.muvekkilId === this.islemGorenMuvekkil.id && d.muvekkil !== this.islemGorenMuvekkil.adSoyad) {
            d.muvekkil = this.islemGorenMuvekkil.adSoyad!;
            this.davaKaydetCloud(d); 
         }
      });
    }
    this.muvekkilFormKapat();
  }

  muvekkilSil(id: number) {
    if (this.davalar.some(d => d.muvekkilId === id)) {
      alert("Bu müvekkilin aktif/kapalı dosyaları var. Lütfen önce dosyalarını siliniz.");
      this.silinecekMuvekkilId = null;
      return;
    }
    this.muvekkilSilCloud(id);
    this.silinecekMuvekkilId = null;
  }

  // --- EVRAK VE FİNANS İŞLEMLERİ (Bulut Senkron) ---
  evrakEkle() {
    if (!this.yeniEvrak.isim || !this.yeniEvrak.url) { this.evrakHata = "Eksik bilgi"; return; }
    let islenecekUrl = this.yeniEvrak.url.trim();
    if (!/^https?:\/\//i.test(islenecekUrl)) islenecekUrl = 'https://' + islenecekUrl;

    const kopyaDava = {...this.seciliDava!};
    if (!kopyaDava.evraklar) kopyaDava.evraklar = [];
    kopyaDava.evraklar.unshift({ id: Date.now(), isim: this.yeniEvrak.isim, url: islenecekUrl, tarih: new Date().toISOString() });
    
    this.davaKaydetCloud(kopyaDava);
    this.yeniEvrak = {};
    this.evrakHata = '';
  }

  evrakSil(id: number) {
    const kopyaDava = {...this.seciliDava!};
    kopyaDava.evraklar = kopyaDava.evraklar!.filter(e => e.id !== id);
    this.davaKaydetCloud(kopyaDava);
  }

  finansalIslemEkle() {
    if (!this.yeniIslem.tutar || !this.yeniIslem.aciklama || !this.yeniIslem.tarih) { this.islemHata = "Eksik bilgi"; return; }
    
    const kopyaDava = {...this.seciliDava!};
    if (!kopyaDava.finansalIslemler) kopyaDava.finansalIslemler = [];
    kopyaDava.finansalIslemler.unshift({
      id: Date.now(),
      tarih: this.yeniIslem.tarih,
      tur: this.yeniIslem.tur as any,
      tutar: this.yeniIslem.tutar,
      aciklama: this.yeniIslem.aciklama
    });
    
    this.davaKaydetCloud(kopyaDava);
    this.yeniIslem = { tur: this.yeniIslem.tur, tarih: new Date().toISOString().split('T')[0], tutar: undefined, aciklama: '' };
    this.islemHata = '';
  }

  finansalIslemSil(id: number) {
    const kopyaDava = {...this.seciliDava!};
    kopyaDava.finansalIslemler = kopyaDava.finansalIslemler!.filter(i => i.id !== id);
    this.davaKaydetCloud(kopyaDava);
  }

  // --- HESAPLAMALAR ---
  getDavaFinans(dava: DavaDosyasi) {
    let odenenVekalet = 0; let masrafGiris = 0; let masrafCikis = 0;
    for (const islem of (dava.finansalIslemler || [])) {
      if (islem.tur === 'Vekalet Ücreti') odenenVekalet += islem.tutar;
      if (islem.tur === 'Masraf Avansı (Giriş)') masrafGiris += islem.tutar;
      if (islem.tur === 'Masraf Harcaması (Çıkış)') masrafCikis += islem.tutar;
    }
    return {
      kalanVekalet: Math.max(0, (dava.vekaletUcreti || 0) - odenenVekalet),
      emanetBakiye: masrafGiris - masrafCikis
    };
  }

  hesaplaMuvekkilFinans(muvekkilId: number) {
    let tvb = 0; let emb = 0;
    const mDavalar = this.davalar.filter(d => d.muvekkilId === muvekkilId);
    for (const d of mDavalar) {
      const f = this.getDavaFinans(d); tvb += f.kalanVekalet; emb += f.emanetBakiye;
    }
    return { kalanVekaletBorcu: tvb, emanetMasrafBakiyesi: emb };
  }

  // --- YARDIMCILAR ---
  silmeOnayiIste(id: number, tur: 'dava'|'muvekkil') { if(tur === 'dava') this.silinecekDavaId = id; else this.silinecekMuvekkilId = id; }
  silmeIptal() { this.silinecekDavaId = null; this.silinecekMuvekkilId = null; }
  guvenliUrl(url: string): string { return url; }

  get aktifDavaSayisi() { return this.davalar.filter(d => d.durum === 'Derdest').length; }
  get yaklasanDurusmaSayisi() {
    const b = new Date(); b.setHours(0,0,0,0);
    return this.davalar.filter(d => d.durusmaTarihi && new Date(d.durusmaTarihi) >= b).length;
  }
  getDurumClass(durum: string) {
    switch (durum) {
      case 'Derdest': return 'bg-green-100 text-green-700 border-green-200';
      case 'İstinaf/Temyiz': return 'bg-orange-100 text-orange-700 border-orange-200';
      case 'Kapalı': return 'bg-slate-100 text-slate-500 border-slate-200';
      default: return 'bg-gray-100 text-gray-700';
    }
  }

  formatTarih(str: string): string { return new Date(str).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }); }
  formatTarihGun(str: string): string { return new Date(str).getDate().toString(); }
  formatTarihAy(str: string): string { return new Date(str).toLocaleDateString('tr-TR', { month: 'short' }); }
  formatTarihYil(str: string): string { return new Date(str).getFullYear().toString(); }
  formatTarihKisa(str: string): string { return str ? new Date(str).toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : ''; }
  formatPara(miktar: number): string { return new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(miktar || 0); }
  hesaplaKalanGun(str: string): string {
    const d = new Date(str); const b = new Date(); b.setHours(0,0,0,0); 
    const f = Math.ceil((d.getTime() - b.getTime()) / (1000 * 3600 * 24));
    return f < 0 ? 'Tarihi Geçti' : (f === 0 ? 'Bugün!' : `${f} Gün Kaldı`);
  }
}

import { bootstrapApplication } from '@angular/platform-browser';
bootstrapApplication(App);