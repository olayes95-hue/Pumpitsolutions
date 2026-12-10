export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      activite_backoffice: {
        Row: {
          action: string
          changed_at: string
          changed_by: string | null
          changed_by_email: string | null
          id: number
          new_data: Json | null
          old_data: Json | null
          row_id: string | null
          table_name: string
        }
        ComputedFields: never
        Insert: {
          action: string
          changed_at?: string
          changed_by?: string | null
          changed_by_email?: string | null
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          row_id?: string | null
          table_name: string
        }
        Update: {
          action?: string
          changed_at?: string
          changed_by?: string | null
          changed_by_email?: string | null
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          row_id?: string | null
          table_name?: string
        }
        Relationships: []
      }
      agent_commission_versements: {
        Row: {
          agent_id: string
          created_at: string
          created_by: string | null
          id: number
          montant: number
          note: string | null
          periode: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          created_at?: string
          created_by?: string | null
          id?: never
          montant: number
          note?: string | null
          periode?: string | null
        }
        Update: {
          agent_id?: string
          created_at?: string
          created_by?: string | null
          id?: never
          montant?: number
          note?: string | null
          periode?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_commission_versements_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_commission_versements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_pays: {
        Row: {
          agent_id: string
          pays_code: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          pays_code: string
        }
        Update: {
          agent_id?: string
          pays_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_pays_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_pays_pays_code_fkey"
            columns: ["pays_code"]
            isOneToOne: false
            referencedRelation: "pays"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "agent_pays_pays_code_fkey"
            columns: ["pays_code"]
            isOneToOne: false
            referencedRelation: "v_pays_publics"
            referencedColumns: ["code"]
          },
        ]
      }
      alert_dismissals: {
        Row: {
          dismissed_at: string | null
          dismissed_by: string | null
          id: number
          note: string | null
          organisation_id: number
          report_date: string | null
          station_id: number | null
          type: string | null
        }
        ComputedFields: never
        Insert: {
          dismissed_at?: string | null
          dismissed_by?: string | null
          id?: never
          note?: string | null
          organisation_id?: number
          report_date?: string | null
          station_id?: number | null
          type?: string | null
        }
        Update: {
          dismissed_at?: string | null
          dismissed_by?: string | null
          id?: never
          note?: string | null
          organisation_id?: number
          report_date?: string | null
          station_id?: number | null
          type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "alert_dismissals_dismissed_by_fkey"
            columns: ["dismissed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alert_dismissals_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alert_dismissals_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alert_dismissals_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "alert_dismissals_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "alert_dismissals_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      assistance_demandes: {
        Row: {
          auteur_nom: string | null
          created_at: string
          created_by: string
          dernier_message_at: string
          id: number
          non_lu_client: boolean
          non_lu_plateforme: boolean
          organisation_id: number
          rappel_demande: boolean
          station_id: number | null
          statut: string
          sujet: string
          telephone_rappel: string | null
        }
        ComputedFields: never
        Insert: {
          auteur_nom?: string | null
          created_at?: string
          created_by: string
          dernier_message_at?: string
          id?: number
          non_lu_client?: boolean
          non_lu_plateforme?: boolean
          organisation_id: number
          rappel_demande?: boolean
          station_id?: number | null
          statut?: string
          sujet: string
          telephone_rappel?: string | null
        }
        Update: {
          auteur_nom?: string | null
          created_at?: string
          created_by?: string
          dernier_message_at?: string
          id?: number
          non_lu_client?: boolean
          non_lu_plateforme?: boolean
          organisation_id?: number
          rappel_demande?: boolean
          station_id?: number | null
          statut?: string
          sujet?: string
          telephone_rappel?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assistance_demandes_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assistance_demandes_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assistance_demandes_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "assistance_demandes_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "assistance_demandes_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      assistance_messages: {
        Row: {
          auteur: string | null
          auteur_nom: string | null
          contenu: string
          created_at: string
          de_plateforme: boolean
          demande_id: number
          id: number
          organisation_id: number
          photo_path: string | null
        }
        ComputedFields: never
        Insert: {
          auteur?: string | null
          auteur_nom?: string | null
          contenu: string
          created_at?: string
          de_plateforme?: boolean
          demande_id: number
          id?: number
          organisation_id: number
          photo_path?: string | null
        }
        Update: {
          auteur?: string | null
          auteur_nom?: string | null
          contenu?: string
          created_at?: string
          de_plateforme?: boolean
          demande_id?: number
          id?: number
          organisation_id?: number
          photo_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assistance_messages_demande_id_fkey"
            columns: ["demande_id"]
            isOneToOne: false
            referencedRelation: "assistance_demandes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assistance_messages_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      attachments: {
        Row: {
          categorie: string | null
          created_at: string | null
          created_by: string | null
          id: number
          note: string | null
          organisation_id: number
          photo_path: string
          report_date: string
          station_id: number | null
        }
        ComputedFields: never
        Insert: {
          categorie?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: never
          note?: string | null
          organisation_id?: number
          photo_path: string
          report_date: string
          station_id?: number | null
        }
        Update: {
          categorie?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: never
          note?: string | null
          organisation_id?: number
          photo_path?: string
          report_date?: string
          station_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "attachments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attachments_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attachments_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attachments_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "attachments_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "attachments_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string | null
          changed_at: string | null
          changed_by: string | null
          changed_by_email: string | null
          id: number
          new_data: Json | null
          old_data: Json | null
          organisation_id: number | null
          row_id: string | null
          station_id: number | null
          table_name: string | null
        }
        ComputedFields: never
        Insert: {
          action?: string | null
          changed_at?: string | null
          changed_by?: string | null
          changed_by_email?: string | null
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          organisation_id?: number | null
          row_id?: string | null
          station_id?: number | null
          table_name?: string | null
        }
        Update: {
          action?: string | null
          changed_at?: string | null
          changed_by?: string | null
          changed_by_email?: string | null
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          organisation_id?: number | null
          row_id?: string | null
          station_id?: number | null
          table_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      bank_line_categories: {
        Row: {
          actif: boolean
          created_at: string | null
          id: number
          is_system: boolean
          key: string
          label: string
          mots_cles: string[]
          ordre: number
          organisation_id: number
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          created_at?: string | null
          id?: never
          is_system?: boolean
          key: string
          label: string
          mots_cles?: string[]
          ordre?: number
          organisation_id?: number
        }
        Update: {
          actif?: boolean
          created_at?: string | null
          id?: never
          is_system?: boolean
          key?: string
          label?: string
          mots_cles?: string[]
          ordre?: number
          organisation_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "bank_line_categories_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      bank_lines: {
        Row: {
          categorie_id: number | null
          created_at: string | null
          created_by: string | null
          date_operation: string
          id: number
          matched_deposit_id: number | null
          matched_mouvement_id: number | null
          montant: number
          note: string | null
          organisation_id: number
          reference: string | null
          station_id: number | null
          type: string
        }
        ComputedFields: never
        Insert: {
          categorie_id?: number | null
          created_at?: string | null
          created_by?: string | null
          date_operation: string
          id?: never
          matched_deposit_id?: number | null
          matched_mouvement_id?: number | null
          montant: number
          note?: string | null
          organisation_id?: number
          reference?: string | null
          station_id?: number | null
          type?: string
        }
        Update: {
          categorie_id?: number | null
          created_at?: string | null
          created_by?: string | null
          date_operation?: string
          id?: never
          matched_deposit_id?: number | null
          matched_mouvement_id?: number | null
          montant?: number
          note?: string | null
          organisation_id?: number
          reference?: string | null
          station_id?: number | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "bank_lines_categorie_id_fkey"
            columns: ["categorie_id"]
            isOneToOne: false
            referencedRelation: "bank_line_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bank_lines_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bank_lines_matched_deposit_id_fkey"
            columns: ["matched_deposit_id"]
            isOneToOne: false
            referencedRelation: "deposits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bank_lines_matched_mouvement_id_fkey"
            columns: ["matched_mouvement_id"]
            isOneToOne: false
            referencedRelation: "compte_bancaire_mouvements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bank_lines_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bank_lines_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bank_lines_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "bank_lines_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "bank_lines_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      charges: {
        Row: {
          categorie: string
          code_comptable: string | null
          created_at: string | null
          created_by: string | null
          date_paiement: string | null
          facture_id: number | null
          id: number
          mois: string
          montant: number
          note: string | null
          organisation_id: number
          photo_path: string | null
          station_id: number | null
          statut: string
        }
        ComputedFields: never
        Insert: {
          categorie: string
          code_comptable?: string | null
          created_at?: string | null
          created_by?: string | null
          date_paiement?: string | null
          facture_id?: number | null
          id?: never
          mois: string
          montant: number
          note?: string | null
          organisation_id?: number
          photo_path?: string | null
          station_id?: number | null
          statut?: string
        }
        Update: {
          categorie?: string
          code_comptable?: string | null
          created_at?: string | null
          created_by?: string | null
          date_paiement?: string | null
          facture_id?: number | null
          id?: never
          mois?: string
          montant?: number
          note?: string | null
          organisation_id?: number
          photo_path?: string | null
          station_id?: number | null
          statut?: string
        }
        Relationships: [
          {
            foreignKeyName: "charges_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charges_facture_id_fkey"
            columns: ["facture_id"]
            isOneToOne: false
            referencedRelation: "factures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charges_facture_id_fkey"
            columns: ["facture_id"]
            isOneToOne: false
            referencedRelation: "v_commission_commerciale"
            referencedColumns: ["facture_id"]
          },
          {
            foreignKeyName: "charges_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charges_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charges_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "charges_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "charges_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      client_remboursements: {
        Row: {
          client_id: number
          created_at: string
          created_by: string | null
          id: number
          montant: number
          note: string | null
          organisation_id: number
          photo_path: string | null
          report_date: string
          station_id: number
        }
        ComputedFields: never
        Insert: {
          client_id: number
          created_at?: string
          created_by?: string | null
          id?: never
          montant: number
          note?: string | null
          organisation_id?: number
          photo_path?: string | null
          report_date?: string
          station_id: number
        }
        Update: {
          client_id?: number
          created_at?: string
          created_by?: string | null
          id?: never
          montant?: number
          note?: string | null
          organisation_id?: number
          photo_path?: string | null
          report_date?: string
          station_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "client_remboursements_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_remboursements_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "v_solde_client"
            referencedColumns: ["client_id"]
          },
          {
            foreignKeyName: "client_remboursements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_remboursements_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_remboursements_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_remboursements_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "client_remboursements_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "client_remboursements_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      clients: {
        Row: {
          actif: boolean
          created_at: string
          created_by: string | null
          id: number
          nom: string
          organisation_id: number
          station_id: number
          telephone: string | null
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          created_at?: string
          created_by?: string | null
          id?: never
          nom: string
          organisation_id?: number
          station_id: number
          telephone?: string | null
        }
        Update: {
          actif?: boolean
          created_at?: string
          created_by?: string | null
          id?: never
          nom?: string
          organisation_id?: number
          station_id?: number
          telephone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "clients_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clients_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clients_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clients_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "clients_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "clients_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      compte_bancaire_mouvements: {
        Row: {
          created_at: string | null
          created_by: string | null
          date_mouvement: string
          id: number
          montant: number
          note: string | null
          organisation_id: number
          photo_path: string | null
          station_id: number | null
          type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          date_mouvement: string
          id?: never
          montant: number
          note?: string | null
          organisation_id?: number
          photo_path?: string | null
          station_id?: number | null
          type: string
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          date_mouvement?: string
          id?: never
          montant?: number
          note?: string | null
          organisation_id?: number
          photo_path?: string | null
          station_id?: number | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "compte_bancaire_mouvements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compte_bancaire_mouvements_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compte_bancaire_mouvements_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compte_bancaire_mouvements_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "compte_bancaire_mouvements_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "compte_bancaire_mouvements_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      compte_bancaire_solde_initial: {
        Row: {
          created_by: string | null
          date_solde: string
          id: number
          montant: number
          note: string | null
          organisation_id: number
          station_id: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_by?: string | null
          date_solde: string
          id?: never
          montant?: number
          note?: string | null
          organisation_id?: number
          station_id?: number | null
          updated_at?: string | null
        }
        Update: {
          created_by?: string | null
          date_solde?: string
          id?: never
          montant?: number
          note?: string | null
          organisation_id?: number
          station_id?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "compte_bancaire_solde_initial_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compte_bancaire_solde_initial_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compte_bancaire_solde_initial_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: true
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compte_bancaire_solde_initial_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: true
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "compte_bancaire_solde_initial_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: true
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "compte_bancaire_solde_initial_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: true
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      conges_demandes: {
        Row: {
          created_at: string
          created_by: string | null
          date_debut: string
          date_fin: string
          decidee_at: string | null
          decidee_par: string | null
          employe_id: string
          id: number
          motif: string | null
          note_decision: string | null
          organisation_id: number
          station_id: number
          statut: string
          type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          date_debut: string
          date_fin: string
          decidee_at?: string | null
          decidee_par?: string | null
          employe_id: string
          id?: never
          motif?: string | null
          note_decision?: string | null
          organisation_id?: number
          station_id: number
          statut?: string
          type: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          date_debut?: string
          date_fin?: string
          decidee_at?: string | null
          decidee_par?: string | null
          employe_id?: string
          id?: never
          motif?: string | null
          note_decision?: string | null
          organisation_id?: number
          station_id?: number
          statut?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "conges_demandes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conges_demandes_decidee_par_fkey"
            columns: ["decidee_par"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conges_demandes_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conges_demandes_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conges_demandes_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conges_demandes_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "conges_demandes_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "conges_demandes_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      connexions_log: {
        Row: {
          created_at: string
          email_tentative: string | null
          id: number
          raison_echec: string | null
          succes: boolean
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email_tentative?: string | null
          id?: never
          raison_echec?: string | null
          succes: boolean
          user_id?: string | null
        }
        Update: {
          created_at?: string
          email_tentative?: string | null
          id?: never
          raison_echec?: string | null
          succes?: boolean
          user_id?: string | null
        }
        Relationships: []
      }
      daily_reports: {
        Row: {
          carburant_extra: Json | null
          created_at: string | null
          created_by: string | null
          e1: number | null
          e1_m: number | null
          e10: number | null
          e10_m: number | null
          e2: number | null
          e2_m: number | null
          e3: number | null
          e3_m: number | null
          e4: number | null
          e4_m: number | null
          e5: number | null
          e5_m: number | null
          e6: number | null
          e6_m: number | null
          e7: number | null
          e7_m: number | null
          e8: number | null
          e8_m: number | null
          e9: number | null
          e9_m: number | null
          ess_bon: number | null
          ess_espece: number | null
          ess_litres: number | null
          ess_pu: number | null
          ess_stock: number | null
          ess_stock_matin: number | null
          g1: number | null
          g1_m: number | null
          g10: number | null
          g10_m: number | null
          g2: number | null
          g2_m: number | null
          g3: number | null
          g3_m: number | null
          g4: number | null
          g4_m: number | null
          g5: number | null
          g5_m: number | null
          g6: number | null
          g6_m: number | null
          g7: number | null
          g7_m: number | null
          g8: number | null
          g8_m: number | null
          g9: number | null
          g9_m: number | null
          gas_bon: number | null
          gas_espece: number | null
          gas_litres: number | null
          gas_pu: number | null
          gas_stock: number | null
          gas_stock_matin: number | null
          gaz_espece: number | null
          gaz_promo_espece: number | null
          gaz_promo_stock: Json | null
          gaz_promo_vendu: Json | null
          gaz_stock_12: number | null
          gaz_stock_3: number | null
          gaz_stock_38: number | null
          gaz_stock_6: number | null
          gaz_vendu_12: number | null
          gaz_vendu_3: number | null
          gaz_vendu_38: number | null
          gaz_vendu_6: number | null
          id: number
          lubrifiant_espece: number | null
          lubrifiant_stock: Json | null
          lubrifiant_vendu: Json | null
          mobile_money: number | null
          note: string | null
          organisation_id: number
          report_date: string
          station_id: number | null
          superette_espece: number | null
          total_bon_cumul: number | null
        }
        ComputedFields: never
        Insert: {
          carburant_extra?: Json | null
          created_at?: string | null
          created_by?: string | null
          e1?: number | null
          e1_m?: number | null
          e10?: number | null
          e10_m?: number | null
          e2?: number | null
          e2_m?: number | null
          e3?: number | null
          e3_m?: number | null
          e4?: number | null
          e4_m?: number | null
          e5?: number | null
          e5_m?: number | null
          e6?: number | null
          e6_m?: number | null
          e7?: number | null
          e7_m?: number | null
          e8?: number | null
          e8_m?: number | null
          e9?: number | null
          e9_m?: number | null
          ess_bon?: number | null
          ess_espece?: number | null
          ess_litres?: number | null
          ess_pu?: number | null
          ess_stock?: number | null
          ess_stock_matin?: number | null
          g1?: number | null
          g1_m?: number | null
          g10?: number | null
          g10_m?: number | null
          g2?: number | null
          g2_m?: number | null
          g3?: number | null
          g3_m?: number | null
          g4?: number | null
          g4_m?: number | null
          g5?: number | null
          g5_m?: number | null
          g6?: number | null
          g6_m?: number | null
          g7?: number | null
          g7_m?: number | null
          g8?: number | null
          g8_m?: number | null
          g9?: number | null
          g9_m?: number | null
          gas_bon?: number | null
          gas_espece?: number | null
          gas_litres?: number | null
          gas_pu?: number | null
          gas_stock?: number | null
          gas_stock_matin?: number | null
          gaz_espece?: number | null
          gaz_promo_espece?: number | null
          gaz_promo_stock?: Json | null
          gaz_promo_vendu?: Json | null
          gaz_stock_12?: number | null
          gaz_stock_3?: number | null
          gaz_stock_38?: number | null
          gaz_stock_6?: number | null
          gaz_vendu_12?: number | null
          gaz_vendu_3?: number | null
          gaz_vendu_38?: number | null
          gaz_vendu_6?: number | null
          id?: never
          lubrifiant_espece?: number | null
          lubrifiant_stock?: Json | null
          lubrifiant_vendu?: Json | null
          mobile_money?: number | null
          note?: string | null
          organisation_id?: number
          report_date: string
          station_id?: number | null
          superette_espece?: number | null
          total_bon_cumul?: number | null
        }
        Update: {
          carburant_extra?: Json | null
          created_at?: string | null
          created_by?: string | null
          e1?: number | null
          e1_m?: number | null
          e10?: number | null
          e10_m?: number | null
          e2?: number | null
          e2_m?: number | null
          e3?: number | null
          e3_m?: number | null
          e4?: number | null
          e4_m?: number | null
          e5?: number | null
          e5_m?: number | null
          e6?: number | null
          e6_m?: number | null
          e7?: number | null
          e7_m?: number | null
          e8?: number | null
          e8_m?: number | null
          e9?: number | null
          e9_m?: number | null
          ess_bon?: number | null
          ess_espece?: number | null
          ess_litres?: number | null
          ess_pu?: number | null
          ess_stock?: number | null
          ess_stock_matin?: number | null
          g1?: number | null
          g1_m?: number | null
          g10?: number | null
          g10_m?: number | null
          g2?: number | null
          g2_m?: number | null
          g3?: number | null
          g3_m?: number | null
          g4?: number | null
          g4_m?: number | null
          g5?: number | null
          g5_m?: number | null
          g6?: number | null
          g6_m?: number | null
          g7?: number | null
          g7_m?: number | null
          g8?: number | null
          g8_m?: number | null
          g9?: number | null
          g9_m?: number | null
          gas_bon?: number | null
          gas_espece?: number | null
          gas_litres?: number | null
          gas_pu?: number | null
          gas_stock?: number | null
          gas_stock_matin?: number | null
          gaz_espece?: number | null
          gaz_promo_espece?: number | null
          gaz_promo_stock?: Json | null
          gaz_promo_vendu?: Json | null
          gaz_stock_12?: number | null
          gaz_stock_3?: number | null
          gaz_stock_38?: number | null
          gaz_stock_6?: number | null
          gaz_vendu_12?: number | null
          gaz_vendu_3?: number | null
          gaz_vendu_38?: number | null
          gaz_vendu_6?: number | null
          id?: never
          lubrifiant_espece?: number | null
          lubrifiant_stock?: Json | null
          lubrifiant_vendu?: Json | null
          mobile_money?: number | null
          note?: string | null
          organisation_id?: number
          report_date?: string
          station_id?: number | null
          superette_espece?: number | null
          total_bon_cumul?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "daily_reports_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_reports_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      deliveries: {
        Row: {
          created_at: string | null
          created_by: string | null
          fournisseur: string | null
          id: number
          montant: number | null
          note: string | null
          organisation_id: number
          pu_achat: number | null
          quantite: number | null
          report_date: string
          station_id: number | null
          supplier_id: number | null
          type: string
          unite: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          fournisseur?: string | null
          id?: never
          montant?: number | null
          note?: string | null
          organisation_id?: number
          pu_achat?: number | null
          quantite?: number | null
          report_date: string
          station_id?: number | null
          supplier_id?: number | null
          type: string
          unite?: string | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          fournisseur?: string | null
          id?: never
          montant?: number | null
          note?: string | null
          organisation_id?: number
          pu_achat?: number | null
          quantite?: number | null
          report_date?: string
          station_id?: number | null
          supplier_id?: number | null
          type?: string
          unite?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "deliveries_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deliveries_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deliveries_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deliveries_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "deliveries_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "deliveries_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "deliveries_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      demandes_explication: {
        Row: {
          created_at: string
          created_by: string | null
          date_limite: string | null
          decided_at: string | null
          decided_by: string | null
          decision: string | null
          employe_id: string
          id: number
          motif: string
          organisation_id: number
          reponse: string | null
          reponse_at: string | null
          station_id: number
          statut: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          date_limite?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision?: string | null
          employe_id: string
          id?: never
          motif: string
          organisation_id?: number
          reponse?: string | null
          reponse_at?: string | null
          station_id: number
          statut?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          date_limite?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision?: string | null
          employe_id?: string
          id?: never
          motif?: string
          organisation_id?: number
          reponse?: string | null
          reponse_at?: string | null
          station_id?: number
          statut?: string
        }
        Relationships: [
          {
            foreignKeyName: "demandes_explication_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "demandes_explication_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "demandes_explication_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "demandes_explication_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "demandes_explication_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "demandes_explication_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "demandes_explication_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "demandes_explication_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      demo_requests: {
        Row: {
          created_at: string
          email: string | null
          id: number
          nb_stations: string | null
          nom: string
          note: string | null
          pays: string | null
          pays_code: string | null
          station: string
          statut: string
          telephone: string
          traite_at: string | null
          traite_par: string | null
          ville: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          id?: never
          nb_stations?: string | null
          nom: string
          note?: string | null
          pays?: string | null
          pays_code?: string | null
          station: string
          statut?: string
          telephone: string
          traite_at?: string | null
          traite_par?: string | null
          ville?: string | null
        }
        Update: {
          created_at?: string
          email?: string | null
          id?: never
          nb_stations?: string | null
          nom?: string
          note?: string | null
          pays?: string | null
          pays_code?: string | null
          station?: string
          statut?: string
          telephone?: string
          traite_at?: string | null
          traite_par?: string | null
          ville?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "demo_requests_pays_code_fkey"
            columns: ["pays_code"]
            isOneToOne: false
            referencedRelation: "pays"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "demo_requests_pays_code_fkey"
            columns: ["pays_code"]
            isOneToOne: false
            referencedRelation: "v_pays_publics"
            referencedColumns: ["code"]
          },
        ]
      }
      deposits: {
        Row: {
          created_at: string | null
          created_by: string | null
          date_ocr: string | null
          deposit_date: string | null
          id: number
          montant: number
          montant_ocr: number | null
          ocr_at: string | null
          ocr_ecart: number | null
          organisation_id: number
          periode_debut: string | null
          periode_fin: string | null
          photo_path: string | null
          pole: string
          ref_bordereau: string | null
          ref_ocr: string | null
          report_date: string
          station_id: number | null
          verifie: boolean
          verifie_at: string | null
          verifie_par: string | null
          verifie_source: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          date_ocr?: string | null
          deposit_date?: string | null
          id?: never
          montant: number
          montant_ocr?: number | null
          ocr_at?: string | null
          ocr_ecart?: number | null
          organisation_id?: number
          periode_debut?: string | null
          periode_fin?: string | null
          photo_path?: string | null
          pole?: string
          ref_bordereau?: string | null
          ref_ocr?: string | null
          report_date: string
          station_id?: number | null
          verifie?: boolean
          verifie_at?: string | null
          verifie_par?: string | null
          verifie_source?: string | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          date_ocr?: string | null
          deposit_date?: string | null
          id?: never
          montant?: number
          montant_ocr?: number | null
          ocr_at?: string | null
          ocr_ecart?: number | null
          organisation_id?: number
          periode_debut?: string | null
          periode_fin?: string | null
          photo_path?: string | null
          pole?: string
          ref_bordereau?: string | null
          ref_ocr?: string | null
          report_date?: string
          station_id?: number | null
          verifie?: boolean
          verifie_at?: string | null
          verifie_par?: string | null
          verifie_source?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "deposits_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deposits_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deposits_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deposits_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "deposits_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "deposits_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "deposits_verifie_par_fkey"
            columns: ["verifie_par"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      dettes_personnel: {
        Row: {
          attribue_par: string | null
          created_at: string
          employe_id: string
          fuel_order_id: number | null
          id: number
          montant: number
          note: string | null
          organisation_id: number
          periode_debut: string
          periode_fin: string
          pole_groupe: string
          station_id: number
        }
        ComputedFields: never
        Insert: {
          attribue_par?: string | null
          created_at?: string
          employe_id: string
          fuel_order_id?: number | null
          id?: never
          montant: number
          note?: string | null
          organisation_id?: number
          periode_debut: string
          periode_fin: string
          pole_groupe: string
          station_id: number
        }
        Update: {
          attribue_par?: string | null
          created_at?: string
          employe_id?: string
          fuel_order_id?: number | null
          id?: never
          montant?: number
          note?: string | null
          organisation_id?: number
          periode_debut?: string
          periode_fin?: string
          pole_groupe?: string
          station_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "dettes_personnel_attribue_par_fkey"
            columns: ["attribue_par"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dettes_personnel_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dettes_personnel_fuel_order_id_fkey"
            columns: ["fuel_order_id"]
            isOneToOne: false
            referencedRelation: "fuel_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dettes_personnel_fuel_order_id_fkey"
            columns: ["fuel_order_id"]
            isOneToOne: false
            referencedRelation: "v_order_lead"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "dettes_personnel_fuel_order_id_fkey"
            columns: ["fuel_order_id"]
            isOneToOne: false
            referencedRelation: "v_order_reception"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "dettes_personnel_fuel_order_id_fkey"
            columns: ["fuel_order_id"]
            isOneToOne: false
            referencedRelation: "v_pertes_livraison"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dettes_personnel_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dettes_personnel_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dettes_personnel_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "dettes_personnel_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "dettes_personnel_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      dettes_personnel_remboursements: {
        Row: {
          created_at: string
          created_by: string | null
          employe_id: string
          id: number
          montant: number
          note: string | null
          organisation_id: number
          photo_path: string | null
          report_date: string
          station_id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          employe_id: string
          id?: never
          montant: number
          note?: string | null
          organisation_id?: number
          photo_path?: string | null
          report_date?: string
          station_id: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          employe_id?: string
          id?: never
          montant?: number
          note?: string | null
          organisation_id?: number
          photo_path?: string | null
          report_date?: string
          station_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "dettes_personnel_remboursements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dettes_personnel_remboursements_employe_id_fkey"
            columns: ["employe_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dettes_personnel_remboursements_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dettes_personnel_remboursements_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dettes_personnel_remboursements_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "dettes_personnel_remboursements_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "dettes_personnel_remboursements_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      expense_categories: {
        Row: {
          actif: boolean
          created_at: string | null
          defaut_pole: string | null
          id: number
          is_system: boolean
          key: string
          label: string
          non_cash: boolean
          ordre: number
          organisation_id: number
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          created_at?: string | null
          defaut_pole?: string | null
          id?: never
          is_system?: boolean
          key: string
          label: string
          non_cash?: boolean
          ordre?: number
          organisation_id?: number
        }
        Update: {
          actif?: boolean
          created_at?: string | null
          defaut_pole?: string | null
          id?: never
          is_system?: boolean
          key?: string
          label?: string
          non_cash?: boolean
          ordre?: number
          organisation_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "expense_categories_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          categorie: string
          client_id: number | null
          created_at: string | null
          created_by: string | null
          id: number
          justificatif: boolean | null
          montant: number
          motif: string | null
          non_cash: boolean
          organisation_id: number
          photo_path: string | null
          pole_split: Json | null
          poles: NonNullable<Json>
          report_date: string
          station_id: number | null
        }
        ComputedFields: never
        Insert: {
          categorie: string
          client_id?: number | null
          created_at?: string | null
          created_by?: string | null
          id?: never
          justificatif?: boolean | null
          montant: number
          motif?: string | null
          non_cash?: boolean
          organisation_id?: number
          photo_path?: string | null
          pole_split?: Json | null
          poles?: NonNullable<Json>
          report_date: string
          station_id?: number | null
        }
        Update: {
          categorie?: string
          client_id?: number | null
          created_at?: string | null
          created_by?: string | null
          id?: never
          justificatif?: boolean | null
          montant?: number
          motif?: string | null
          non_cash?: boolean
          organisation_id?: number
          photo_path?: string | null
          pole_split?: Json | null
          poles?: NonNullable<Json>
          report_date?: string
          station_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "expenses_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "v_solde_client"
            referencedColumns: ["client_id"]
          },
          {
            foreignKeyName: "expenses_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "expenses_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "expenses_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      factures: {
        Row: {
          created_at: string
          created_by: string | null
          date_emission: string
          designation: string
          devise_symbole: string | null
          emetteur_raison_sociale: string | null
          formule: string
          id: number
          lignes: Json | null
          mode_paiement: string | null
          montant_ht: number
          montant_ttc: number
          montant_tva: number
          numero: string
          organisation_id: number
          paye_le: string | null
          periode_debut: string
          periode_fin: string
          prix_unitaire: number
          quantite: number
          reference_paiement: string | null
          statut: string
          taux_tva: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          date_emission?: string
          designation: string
          devise_symbole?: string | null
          emetteur_raison_sociale?: string | null
          formule: string
          id?: number
          lignes?: Json | null
          mode_paiement?: string | null
          montant_ht: number
          montant_ttc: number
          montant_tva?: number
          numero: string
          organisation_id: number
          paye_le?: string | null
          periode_debut: string
          periode_fin: string
          prix_unitaire: number
          quantite: number
          reference_paiement?: string | null
          statut?: string
          taux_tva?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          date_emission?: string
          designation?: string
          devise_symbole?: string | null
          emetteur_raison_sociale?: string | null
          formule?: string
          id?: number
          lignes?: Json | null
          mode_paiement?: string | null
          montant_ht?: number
          montant_ttc?: number
          montant_tva?: number
          numero?: string
          organisation_id?: number
          paye_le?: string | null
          periode_debut?: string
          periode_fin?: string
          prix_unitaire?: number
          quantite?: number
          reference_paiement?: string | null
          statut?: string
          taux_tva?: number
        }
        Relationships: [
          {
            foreignKeyName: "factures_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_bons_reconciliation: {
        Row: {
          created_by: string | null
          id: number
          mois: string
          montant_direction: number
          note: string | null
          organisation_id: number
          station_id: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_by?: string | null
          id?: never
          mois: string
          montant_direction?: number
          note?: string | null
          organisation_id?: number
          station_id?: number | null
          updated_at?: string | null
        }
        Update: {
          created_by?: string | null
          id?: never
          mois?: string
          montant_direction?: number
          note?: string | null
          organisation_id?: number
          station_id?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "finance_bons_reconciliation_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_bons_reconciliation_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_bons_reconciliation_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_bons_reconciliation_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "finance_bons_reconciliation_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "finance_bons_reconciliation_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      finance_periodes_verrouillees: {
        Row: {
          id: number
          mois: string
          organisation_id: number
          station_id: number | null
          verrouille_at: string | null
          verrouille_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: never
          mois: string
          organisation_id?: number
          station_id?: number | null
          verrouille_at?: string | null
          verrouille_by?: string | null
        }
        Update: {
          id?: never
          mois?: string
          organisation_id?: number
          station_id?: number | null
          verrouille_at?: string | null
          verrouille_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "finance_periodes_verrouillees_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_periodes_verrouillees_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_periodes_verrouillees_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "finance_periodes_verrouillees_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "finance_periodes_verrouillees_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "finance_periodes_verrouillees_verrouille_by_fkey"
            columns: ["verrouille_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_soldes_ouverture: {
        Row: {
          created_by: string | null
          date_ouverture: string
          id: number
          montant: number
          note: string | null
          organisation_id: number
          station_id: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_by?: string | null
          date_ouverture: string
          id?: never
          montant?: number
          note?: string | null
          organisation_id?: number
          station_id?: number | null
          updated_at?: string | null
        }
        Update: {
          created_by?: string | null
          date_ouverture?: string
          id?: never
          montant?: number
          note?: string | null
          organisation_id?: number
          station_id?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "finance_soldes_ouverture_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_soldes_ouverture_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_soldes_ouverture_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: true
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_soldes_ouverture_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: true
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "finance_soldes_ouverture_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: true
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "finance_soldes_ouverture_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: true
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      fonctions_catalogue: {
        Row: {
          description: string | null
          key: string
          label: string
          ordre: number
        }
        ComputedFields: never
        Insert: {
          description?: string | null
          key: string
          label: string
          ordre?: number
        }
        Update: {
          description?: string | null
          key?: string
          label?: string
          ordre?: number
        }
        Relationships: []
      }
      formules: {
        Row: {
          actif: boolean
          activites: string[]
          description: string | null
          fonctions: string[]
          key: string
          label: string
          max_utilisateurs_station: number | null
          mise_en_avant_vitrine: boolean
          ordre: number
          points_forts_vitrine: string[]
          prix_mensuel: number
          promo_annuel: number | null
          promo_debut: string | null
          promo_fin: string | null
          promo_label: string | null
          promo_mensuel: number | null
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          activites?: string[]
          description?: string | null
          fonctions?: string[]
          key: string
          label: string
          max_utilisateurs_station?: number | null
          mise_en_avant_vitrine?: boolean
          ordre?: number
          points_forts_vitrine?: string[]
          prix_mensuel: number
          promo_annuel?: number | null
          promo_debut?: string | null
          promo_fin?: string | null
          promo_label?: string | null
          promo_mensuel?: number | null
        }
        Update: {
          actif?: boolean
          activites?: string[]
          description?: string | null
          fonctions?: string[]
          key?: string
          label?: string
          max_utilisateurs_station?: number | null
          mise_en_avant_vitrine?: boolean
          ordre?: number
          points_forts_vitrine?: string[]
          prix_mensuel?: number
          promo_annuel?: number | null
          promo_debut?: string | null
          promo_fin?: string | null
          promo_label?: string | null
          promo_mensuel?: number | null
        }
        Relationships: []
      }
      formules_prix_pays: {
        Row: {
          formule: string
          pays_code: string
          plancher_mensuel: number
          prix_annuel: number | null
          prix_mensuel: number
          promo_annuel: number | null
          promo_debut: string | null
          promo_fin: string | null
          promo_label: string | null
          promo_mensuel: number | null
        }
        ComputedFields: never
        Insert: {
          formule: string
          pays_code: string
          plancher_mensuel?: number
          prix_annuel?: number | null
          prix_mensuel: number
          promo_annuel?: number | null
          promo_debut?: string | null
          promo_fin?: string | null
          promo_label?: string | null
          promo_mensuel?: number | null
        }
        Update: {
          formule?: string
          pays_code?: string
          plancher_mensuel?: number
          prix_annuel?: number | null
          prix_mensuel?: number
          promo_annuel?: number | null
          promo_debut?: string | null
          promo_fin?: string | null
          promo_label?: string | null
          promo_mensuel?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "formules_prix_pays_formule_fkey"
            columns: ["formule"]
            isOneToOne: false
            referencedRelation: "formules"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "formules_prix_pays_formule_fkey"
            columns: ["formule"]
            isOneToOne: false
            referencedRelation: "v_formules_publiques"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "formules_prix_pays_pays_code_fkey"
            columns: ["pays_code"]
            isOneToOne: false
            referencedRelation: "pays"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "formules_prix_pays_pays_code_fkey"
            columns: ["pays_code"]
            isOneToOne: false
            referencedRelation: "v_pays_publics"
            referencedColumns: ["code"]
          },
        ]
      }
      fuel_orders: {
        Row: {
          avec_consigne: boolean
          bons_base: number | null
          categorie: string | null
          cheque_montant: number | null
          cheque_ref: string | null
          consigne_seule: boolean
          created_at: string | null
          cuve_apres: number | null
          cuve_avant: number | null
          date_lancement: string | null
          date_proposition: string | null
          id: number
          lancee_at: string | null
          lignes: Json | null
          mode_paiement: string | null
          montant: number | null
          montant_paiement: number | null
          motif_refus: string | null
          note: string | null
          organisation_id: number
          prix_achat: number | null
          produit: string
          proposed_at: string | null
          proposed_by: string | null
          quantite_commandee: number | null
          recu_at: string | null
          recu_by: string | null
          report_date: string | null
          station_id: number | null
          statut: string
          validated_at: string | null
          validated_by: string | null
        }
        ComputedFields: never
        Insert: {
          avec_consigne?: boolean
          bons_base?: number | null
          categorie?: string | null
          cheque_montant?: number | null
          cheque_ref?: string | null
          consigne_seule?: boolean
          created_at?: string | null
          cuve_apres?: number | null
          cuve_avant?: number | null
          date_lancement?: string | null
          date_proposition?: string | null
          id?: never
          lancee_at?: string | null
          lignes?: Json | null
          mode_paiement?: string | null
          montant?: number | null
          montant_paiement?: number | null
          motif_refus?: string | null
          note?: string | null
          organisation_id?: number
          prix_achat?: number | null
          produit: string
          proposed_at?: string | null
          proposed_by?: string | null
          quantite_commandee?: number | null
          recu_at?: string | null
          recu_by?: string | null
          report_date?: string | null
          station_id?: number | null
          statut?: string
          validated_at?: string | null
          validated_by?: string | null
        }
        Update: {
          avec_consigne?: boolean
          bons_base?: number | null
          categorie?: string | null
          cheque_montant?: number | null
          cheque_ref?: string | null
          consigne_seule?: boolean
          created_at?: string | null
          cuve_apres?: number | null
          cuve_avant?: number | null
          date_lancement?: string | null
          date_proposition?: string | null
          id?: never
          lancee_at?: string | null
          lignes?: Json | null
          mode_paiement?: string | null
          montant?: number | null
          montant_paiement?: number | null
          motif_refus?: string | null
          note?: string | null
          organisation_id?: number
          prix_achat?: number | null
          produit?: string
          proposed_at?: string | null
          proposed_by?: string | null
          quantite_commandee?: number | null
          recu_at?: string | null
          recu_by?: string | null
          report_date?: string | null
          station_id?: number | null
          statut?: string
          validated_at?: string | null
          validated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fuel_orders_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fuel_orders_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fuel_orders_recu_by_fkey"
            columns: ["recu_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fuel_orders_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fuel_orders_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "fuel_orders_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "fuel_orders_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "fuel_orders_validated_by_fkey"
            columns: ["validated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      gaz_mouvements_bouteilles: {
        Row: {
          created_at: string
          created_by: string | null
          id: number
          montant_consigne: number | null
          note: string | null
          organisation_id: number
          quantite: number
          report_date: string
          station_id: number
          taille: string
          type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: never
          montant_consigne?: number | null
          note?: string | null
          organisation_id?: number
          quantite: number
          report_date?: string
          station_id: number
          taille: string
          type: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: never
          montant_consigne?: number | null
          note?: string | null
          organisation_id?: number
          quantite?: number
          report_date?: string
          station_id?: number
          taille?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "gaz_mouvements_bouteilles_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gaz_mouvements_bouteilles_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gaz_mouvements_bouteilles_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gaz_mouvements_bouteilles_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "gaz_mouvements_bouteilles_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "gaz_mouvements_bouteilles_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      gaz_promo_receptions: {
        Row: {
          created_at: string
          created_by: string | null
          date_echeance: string
          id: number
          montant_retour_fournisseur: number
          note: string | null
          organisation_id: number
          photo_path: string | null
          prix_vente_unitaire: number
          quantite: number
          regle_le: string | null
          report_date: string
          station_id: number
          statut: string
          taille: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          date_echeance: string
          id?: never
          montant_retour_fournisseur: number
          note?: string | null
          organisation_id?: number
          photo_path?: string | null
          prix_vente_unitaire: number
          quantite: number
          regle_le?: string | null
          report_date?: string
          station_id: number
          statut?: string
          taille: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          date_echeance?: string
          id?: never
          montant_retour_fournisseur?: number
          note?: string | null
          organisation_id?: number
          photo_path?: string | null
          prix_vente_unitaire?: number
          quantite?: number
          regle_le?: string | null
          report_date?: string
          station_id?: number
          statut?: string
          taille?: string
        }
        Relationships: [
          {
            foreignKeyName: "gaz_promo_receptions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gaz_promo_receptions_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gaz_promo_receptions_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gaz_promo_receptions_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "gaz_promo_receptions_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "gaz_promo_receptions_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      inspections: {
        Row: {
          a_adresser_direction: boolean
          actions_direction: string | null
          agent_contact: string | null
          agent_nom: string | null
          conforme: boolean | null
          created_at: string | null
          created_by: string | null
          date_controle: string
          fiche_photo_path: string | null
          heure_arrivee: string | null
          heure_depart: string | null
          id: number
          motif: string | null
          observations: string | null
          organisation_id: number
          organisme: string | null
          pieces_a_remplacer: string | null
          pompes: string | null
          pompes_detail: Json | null
          prelevement_litres: number | null
          retour_cuve_litres: number | null
          station_id: number | null
          traite: boolean
        }
        ComputedFields: never
        Insert: {
          a_adresser_direction?: boolean
          actions_direction?: string | null
          agent_contact?: string | null
          agent_nom?: string | null
          conforme?: boolean | null
          created_at?: string | null
          created_by?: string | null
          date_controle: string
          fiche_photo_path?: string | null
          heure_arrivee?: string | null
          heure_depart?: string | null
          id?: never
          motif?: string | null
          observations?: string | null
          organisation_id?: number
          organisme?: string | null
          pieces_a_remplacer?: string | null
          pompes?: string | null
          pompes_detail?: Json | null
          prelevement_litres?: number | null
          retour_cuve_litres?: number | null
          station_id?: number | null
          traite?: boolean
        }
        Update: {
          a_adresser_direction?: boolean
          actions_direction?: string | null
          agent_contact?: string | null
          agent_nom?: string | null
          conforme?: boolean | null
          created_at?: string | null
          created_by?: string | null
          date_controle?: string
          fiche_photo_path?: string | null
          heure_arrivee?: string | null
          heure_depart?: string | null
          id?: never
          motif?: string | null
          observations?: string | null
          organisation_id?: number
          organisme?: string | null
          pieces_a_remplacer?: string | null
          pompes?: string | null
          pompes_detail?: Json | null
          prelevement_litres?: number | null
          retour_cuve_litres?: number | null
          station_id?: number | null
          traite?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "inspections_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inspections_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inspections_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inspections_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "inspections_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "inspections_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      notification_cursors: {
        Row: {
          dernier_at: string
          trigger_key: string
        }
        ComputedFields: never
        Insert: {
          dernier_at?: string
          trigger_key: string
        }
        Update: {
          dernier_at?: string
          trigger_key?: string
        }
        Relationships: []
      }
      notification_log: {
        Row: {
          destinataire_email: string
          envoye_at: string | null
          erreur: string | null
          id: number
          payload: Json | null
          rule_id: number | null
          statut: string
          sujet: string | null
          trigger_key: string
        }
        ComputedFields: never
        Insert: {
          destinataire_email: string
          envoye_at?: string | null
          erreur?: string | null
          id?: never
          payload?: Json | null
          rule_id?: number | null
          statut: string
          sujet?: string | null
          trigger_key: string
        }
        Update: {
          destinataire_email?: string
          envoye_at?: string | null
          erreur?: string | null
          id?: never
          payload?: Json | null
          rule_id?: number | null
          statut?: string
          sujet?: string | null
          trigger_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_log_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "notification_rules"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_rules: {
        Row: {
          actif: boolean
          corps_html: string
          created_at: string | null
          created_by: string | null
          destinataires: NonNullable<Json>
          formules: string[] | null
          id: number
          nom: string
          requiert_fonction: string | null
          sujet: string
          trigger_key: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          corps_html: string
          created_at?: string | null
          created_by?: string | null
          destinataires: NonNullable<Json>
          formules?: string[] | null
          id?: never
          nom: string
          requiert_fonction?: string | null
          sujet: string
          trigger_key: string
          updated_at?: string | null
        }
        Update: {
          actif?: boolean
          corps_html?: string
          created_at?: string | null
          created_by?: string | null
          destinataires?: NonNullable<Json>
          formules?: string[] | null
          id?: never
          nom?: string
          requiert_fonction?: string | null
          sujet?: string
          trigger_key?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notification_rules_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string | null
          id: number
          message: string | null
          organisation_id: number
          resolved: boolean | null
          station_id: number | null
          type: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: never
          message?: string | null
          organisation_id?: number
          resolved?: boolean | null
          station_id?: number | null
          type?: string | null
        }
        Update: {
          created_at?: string | null
          id?: never
          message?: string | null
          organisation_id?: number
          resolved?: boolean | null
          station_id?: number | null
          type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "notifications_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "notifications_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      order_receptions: {
        Row: {
          created_at: string | null
          created_by: string | null
          cuve_apres: number | null
          cuve_avant: number | null
          id: number
          montant: number | null
          note: string | null
          order_id: number | null
          organisation_id: number
          photo_path: string | null
          prix_achat: number | null
          quantite_recue: number
          report_date: string | null
          station_id: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          cuve_apres?: number | null
          cuve_avant?: number | null
          id?: never
          montant?: number | null
          note?: string | null
          order_id?: number | null
          organisation_id?: number
          photo_path?: string | null
          prix_achat?: number | null
          quantite_recue: number
          report_date?: string | null
          station_id?: number | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          cuve_apres?: number | null
          cuve_avant?: number | null
          id?: never
          montant?: number | null
          note?: string | null
          order_id?: number | null
          organisation_id?: number
          photo_path?: string | null
          prix_achat?: number | null
          quantite_recue?: number
          report_date?: string | null
          station_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "order_receptions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_receptions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "fuel_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_receptions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "v_order_lead"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_receptions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "v_order_reception"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_receptions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "v_pertes_livraison"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_receptions_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_receptions_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_receptions_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "order_receptions_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "order_receptions_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      organisations: {
        Row: {
          abonnement_jusqu_au: string | null
          accepte_inscription_sans_code: boolean
          adresse: string | null
          apporte_par: string | null
          code_invitation: string
          created_at: string
          devise_symbole: string
          essai_jusqu_au: string | null
          formule: string
          id: number
          ifu: string | null
          nom: string
          pays: string
          pays_code: string | null
          statut: string
          taux_impot_resultat: number
          telephone: string | null
          updated_at: string | null
          organisation_accessible: boolean | null
        }
        ComputedFields: "organisation_accessible"
        Insert: {
          abonnement_jusqu_au?: string | null
          accepte_inscription_sans_code?: boolean
          adresse?: string | null
          apporte_par?: string | null
          code_invitation?: string
          created_at?: string
          devise_symbole?: string
          essai_jusqu_au?: string | null
          formule?: string
          id?: number
          ifu?: string | null
          nom: string
          pays?: string
          pays_code?: string | null
          statut?: string
          taux_impot_resultat?: number
          telephone?: string | null
          updated_at?: string | null
        }
        Update: {
          abonnement_jusqu_au?: string | null
          accepte_inscription_sans_code?: boolean
          adresse?: string | null
          apporte_par?: string | null
          code_invitation?: string
          created_at?: string
          devise_symbole?: string
          essai_jusqu_au?: string | null
          formule?: string
          id?: number
          ifu?: string | null
          nom?: string
          pays?: string
          pays_code?: string | null
          statut?: string
          taux_impot_resultat?: number
          telephone?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organisations_apporte_par_fkey"
            columns: ["apporte_par"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organisations_formule_fkey"
            columns: ["formule"]
            isOneToOne: false
            referencedRelation: "formules"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "organisations_formule_fkey"
            columns: ["formule"]
            isOneToOne: false
            referencedRelation: "v_formules_publiques"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "organisations_pays_code_fkey"
            columns: ["pays_code"]
            isOneToOne: false
            referencedRelation: "pays"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "organisations_pays_code_fkey"
            columns: ["pays_code"]
            isOneToOne: false
            referencedRelation: "v_pays_publics"
            referencedColumns: ["code"]
          },
        ]
      }
      pays: {
        Row: {
          code: string
          couleur_primaire: string
          couleur_sombre: string
          created_at: string
          devise_symbole: string
          essai_formule: string | null
          essai_jours: number
          frais_mise_en_service: number | null
          fuseau_horaire: string | null
          indicatif_telephonique: string | null
          legal: NonNullable<Json>
          logo_inverse: string | null
          logo_principal: string | null
          nom: string
          organisme_controle: string | null
          paiement: NonNullable<Json>
          partenaire_id: string | null
          prefixe_facture: string | null
          redevance_station_mensuelle: number | null
          statut: string
          support: NonNullable<Json>
          taux_impot_resultat_defaut: number
          taux_tva: number
        }
        ComputedFields: never
        Insert: {
          code: string
          couleur_primaire?: string
          couleur_sombre?: string
          created_at?: string
          devise_symbole?: string
          essai_formule?: string | null
          essai_jours?: number
          frais_mise_en_service?: number | null
          fuseau_horaire?: string | null
          indicatif_telephonique?: string | null
          legal?: NonNullable<Json>
          logo_inverse?: string | null
          logo_principal?: string | null
          nom: string
          organisme_controle?: string | null
          paiement?: NonNullable<Json>
          partenaire_id?: string | null
          prefixe_facture?: string | null
          redevance_station_mensuelle?: number | null
          statut?: string
          support?: NonNullable<Json>
          taux_impot_resultat_defaut?: number
          taux_tva?: number
        }
        Update: {
          code?: string
          couleur_primaire?: string
          couleur_sombre?: string
          created_at?: string
          devise_symbole?: string
          essai_formule?: string | null
          essai_jours?: number
          frais_mise_en_service?: number | null
          fuseau_horaire?: string | null
          indicatif_telephonique?: string | null
          legal?: NonNullable<Json>
          logo_inverse?: string | null
          logo_principal?: string | null
          nom?: string
          organisme_controle?: string | null
          paiement?: NonNullable<Json>
          partenaire_id?: string | null
          prefixe_facture?: string | null
          redevance_station_mensuelle?: number | null
          statut?: string
          support?: NonNullable<Json>
          taux_impot_resultat_defaut?: number
          taux_tva?: number
        }
        Relationships: [
          {
            foreignKeyName: "pays_essai_formule_fkey"
            columns: ["essai_formule"]
            isOneToOne: false
            referencedRelation: "formules"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "pays_essai_formule_fkey"
            columns: ["essai_formule"]
            isOneToOne: false
            referencedRelation: "v_formules_publiques"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "pays_partenaire_id_fkey"
            columns: ["partenaire_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      permissions: {
        Row: {
          category: string | null
          created_at: string | null
          key: string
          label: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string | null
          key: string
          label: string
        }
        Update: {
          category?: string | null
          created_at?: string | null
          key?: string
          label?: string
        }
        Relationships: []
      }
      plateforme_charges: {
        Row: {
          categorie: string
          created_at: string | null
          created_by: string | null
          date_paiement: string | null
          id: number
          mois: string
          montant: number
          note: string | null
          statut: string
        }
        ComputedFields: never
        Insert: {
          categorie: string
          created_at?: string | null
          created_by?: string | null
          date_paiement?: string | null
          id?: never
          mois: string
          montant: number
          note?: string | null
          statut?: string
        }
        Update: {
          categorie?: string
          created_at?: string | null
          created_by?: string | null
          date_paiement?: string | null
          id?: never
          mois?: string
          montant?: number
          note?: string | null
          statut?: string
        }
        Relationships: [
          {
            foreignKeyName: "plateforme_charges_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      plateforme_reglages: {
        Row: {
          adresse: string | null
          coordonnees_bancaires: string | null
          email: string | null
          essai_formule: string | null
          essai_jours: number
          horaires_assistance: string | null
          id: number
          ifu: string | null
          prefixe_facture: string
          raison_sociale: string
          rccm: string | null
          suspendre_fin_essai: boolean
          taux_tva: number
          telephone: string | null
          telephone_assistance: string | null
          whatsapp_assistance: string | null
        }
        ComputedFields: never
        Insert: {
          adresse?: string | null
          coordonnees_bancaires?: string | null
          email?: string | null
          essai_formule?: string | null
          essai_jours?: number
          horaires_assistance?: string | null
          id?: number
          ifu?: string | null
          prefixe_facture?: string
          raison_sociale?: string
          rccm?: string | null
          suspendre_fin_essai?: boolean
          taux_tva?: number
          telephone?: string | null
          telephone_assistance?: string | null
          whatsapp_assistance?: string | null
        }
        Update: {
          adresse?: string | null
          coordonnees_bancaires?: string | null
          email?: string | null
          essai_formule?: string | null
          essai_jours?: number
          horaires_assistance?: string | null
          id?: number
          ifu?: string | null
          prefixe_facture?: string
          raison_sociale?: string
          rccm?: string | null
          suspendre_fin_essai?: boolean
          taux_tva?: number
          telephone?: string | null
          telephone_assistance?: string | null
          whatsapp_assistance?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "plateforme_reglages_essai_formule_fkey"
            columns: ["essai_formule"]
            isOneToOne: false
            referencedRelation: "formules"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "plateforme_reglages_essai_formule_fkey"
            columns: ["essai_formule"]
            isOneToOne: false
            referencedRelation: "v_formules_publiques"
            referencedColumns: ["key"]
          },
        ]
      }
      plateforme_roles: {
        Row: {
          description: string | null
          key: string
          label: string
          ordre: number
          permissions: string[]
        }
        ComputedFields: never
        Insert: {
          description?: string | null
          key: string
          label: string
          ordre?: number
          permissions?: string[]
        }
        Update: {
          description?: string | null
          key?: string
          label?: string
          ordre?: number
          permissions?: string[]
        }
        Relationships: []
      }
      price_history: {
        Row: {
          ancienne_valeur: number | null
          categorie: string | null
          champ: string
          changed_at: string
          changed_by: string | null
          id: number
          nouvelle_valeur: number | null
          organisation_id: number
          produit: string
          scope: string
        }
        ComputedFields: never
        Insert: {
          ancienne_valeur?: number | null
          categorie?: string | null
          champ: string
          changed_at?: string
          changed_by?: string | null
          id?: never
          nouvelle_valeur?: number | null
          organisation_id?: number
          produit: string
          scope: string
        }
        Update: {
          ancienne_valeur?: number | null
          categorie?: string | null
          champ?: string
          changed_at?: string
          changed_by?: string | null
          id?: never
          nouvelle_valeur?: number | null
          organisation_id?: number
          produit?: string
          scope?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_history_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      product_price_requests: {
        Row: {
          champ: string
          demande_at: string | null
          demande_par: string | null
          id: number
          motif: string | null
          note_traitement: string | null
          organisation_id: number
          prix_actuel: number | null
          prix_demande: number
          product_id: number
          station_id: number | null
          statut: string
          traite_at: string | null
          traite_par: string | null
        }
        ComputedFields: never
        Insert: {
          champ?: string
          demande_at?: string | null
          demande_par?: string | null
          id?: never
          motif?: string | null
          note_traitement?: string | null
          organisation_id?: number
          prix_actuel?: number | null
          prix_demande: number
          product_id: number
          station_id?: number | null
          statut?: string
          traite_at?: string | null
          traite_par?: string | null
        }
        Update: {
          champ?: string
          demande_at?: string | null
          demande_par?: string | null
          id?: never
          motif?: string | null
          note_traitement?: string | null
          organisation_id?: number
          prix_actuel?: number | null
          prix_demande?: number
          product_id?: number
          station_id?: number | null
          statut?: string
          traite_at?: string | null
          traite_par?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_price_requests_demande_par_fkey"
            columns: ["demande_par"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_price_requests_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_price_requests_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_price_requests_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_price_requests_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "product_price_requests_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "product_price_requests_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "product_price_requests_traite_par_fkey"
            columns: ["traite_par"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          actif: boolean | null
          categorie: string
          conditionnement_nom: string | null
          conditionnement_qte: number | null
          consigne_prix: number | null
          consigne_prix_achat: number | null
          created_at: string | null
          created_by: string | null
          id: number
          nom: string
          ordre: number | null
          organisation_id: number
          prix_achat: number | null
          prix_achat_gros: number | null
          prix_vente: number | null
          seuil: number | null
          station_id: number | null
          statut: string
          unite: string | null
          unite_stock: string | null
        }
        ComputedFields: never
        Insert: {
          actif?: boolean | null
          categorie: string
          conditionnement_nom?: string | null
          conditionnement_qte?: number | null
          consigne_prix?: number | null
          consigne_prix_achat?: number | null
          created_at?: string | null
          created_by?: string | null
          id?: never
          nom: string
          ordre?: number | null
          organisation_id?: number
          prix_achat?: number | null
          prix_achat_gros?: number | null
          prix_vente?: number | null
          seuil?: number | null
          station_id?: number | null
          statut?: string
          unite?: string | null
          unite_stock?: string | null
        }
        Update: {
          actif?: boolean | null
          categorie?: string
          conditionnement_nom?: string | null
          conditionnement_qte?: number | null
          consigne_prix?: number | null
          consigne_prix_achat?: number | null
          created_at?: string | null
          created_by?: string | null
          id?: never
          nom?: string
          ordre?: number | null
          organisation_id?: number
          prix_achat?: number | null
          prix_achat_gros?: number | null
          prix_vente?: number | null
          seuil?: number | null
          station_id?: number | null
          statut?: string
          unite?: string | null
          unite_stock?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "products_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "products_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "products_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      profile_permissions_override: {
        Row: {
          created_at: string | null
          created_by: string | null
          granted: boolean
          organisation_id: number
          permission_key: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          granted: boolean
          organisation_id?: number
          permission_key: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          granted?: boolean
          organisation_id?: number
          permission_key?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "profile_permissions_override_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profile_permissions_override_permission_key_fkey"
            columns: ["permission_key"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "profile_permissions_override_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_stations: {
        Row: {
          created_at: string | null
          organisation_id: number
          profile_id: string
          station_id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          organisation_id?: number
          profile_id: string
          station_id: number
        }
        Update: {
          created_at?: string | null
          organisation_id?: number
          profile_id?: string
          station_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "profile_stations_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profile_stations_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profile_stations_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profile_stations_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "profile_stations_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "profile_stations_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      profiles: {
        Row: {
          approved: boolean
          assurance_maladie_fin: string | null
          cnss_declare: boolean | null
          commission_taux: number | null
          commission_type: string | null
          contrat_fin: string | null
          contrat_type: string | null
          created_at: string | null
          full_name: string | null
          id: string
          is_platform_admin: boolean
          membre_equipe_malgre_agent: boolean
          organisation_id: number | null
          plateforme_role: string | null
          role: string
          salaire_mensuel: number | null
          station_id: number | null
          updated_at: string | null
          visite_medicale_le: string | null
          visite_medicale_mois: number
        }
        ComputedFields: never
        Insert: {
          approved?: boolean
          assurance_maladie_fin?: string | null
          cnss_declare?: boolean | null
          commission_taux?: number | null
          commission_type?: string | null
          contrat_fin?: string | null
          contrat_type?: string | null
          created_at?: string | null
          full_name?: string | null
          id: string
          is_platform_admin?: boolean
          membre_equipe_malgre_agent?: boolean
          organisation_id?: number | null
          plateforme_role?: string | null
          role?: string
          salaire_mensuel?: number | null
          station_id?: number | null
          updated_at?: string | null
          visite_medicale_le?: string | null
          visite_medicale_mois?: number
        }
        Update: {
          approved?: boolean
          assurance_maladie_fin?: string | null
          cnss_declare?: boolean | null
          commission_taux?: number | null
          commission_type?: string | null
          contrat_fin?: string | null
          contrat_type?: string | null
          created_at?: string | null
          full_name?: string | null
          id?: string
          is_platform_admin?: boolean
          membre_equipe_malgre_agent?: boolean
          organisation_id?: number | null
          plateforme_role?: string | null
          role?: string
          salaire_mensuel?: number | null
          station_id?: number | null
          updated_at?: string | null
          visite_medicale_le?: string | null
          visite_medicale_mois?: number
        }
        Relationships: [
          {
            foreignKeyName: "profiles_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_plateforme_role_fkey"
            columns: ["plateforme_role"]
            isOneToOne: false
            referencedRelation: "plateforme_roles"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "profiles_role_fkey"
            columns: ["role"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "profiles_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "profiles_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "profiles_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          created_at: string | null
          permission_key: string
          role_key: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          permission_key: string
          role_key: string
        }
        Update: {
          created_at?: string | null
          permission_key?: string
          role_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_key_fkey"
            columns: ["permission_key"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "role_permissions_role_key_fkey"
            columns: ["role_key"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["key"]
          },
        ]
      }
      roles: {
        Row: {
          created_at: string | null
          is_system: boolean
          key: string
          label: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          is_system?: boolean
          key: string
          label: string
        }
        Update: {
          created_at?: string | null
          is_system?: boolean
          key?: string
          label?: string
        }
        Relationships: []
      }
      settings: {
        Row: {
          bons_utilisables_commande: boolean
          deconnexion_auto_heures: number
          delai_livraison_jours: number | null
          essence_pa: number | null
          essence_pv: number
          gasoil_pa: number | null
          gasoil_pv: number
          id: number
          jours_correction_gerant: number
          jours_securite: number | null
          marge_unitaire: number
          organisation_id: number
          photo_obligatoire: boolean
          pompe_inactive_apres: number
          seuil_rupture: number
          superette_commission_reelle: boolean
          superette_stock_initial: number | null
          taux_gaz: number | null
          taux_perte_acceptable: number | null
          taux_superette: number | null
        }
        ComputedFields: never
        Insert: {
          bons_utilisables_commande?: boolean
          deconnexion_auto_heures?: number
          delai_livraison_jours?: number | null
          essence_pa?: number | null
          essence_pv?: number
          gasoil_pa?: number | null
          gasoil_pv?: number
          id?: number
          jours_correction_gerant?: number
          jours_securite?: number | null
          marge_unitaire?: number
          organisation_id?: number
          photo_obligatoire?: boolean
          pompe_inactive_apres?: number
          seuil_rupture?: number
          superette_commission_reelle?: boolean
          superette_stock_initial?: number | null
          taux_gaz?: number | null
          taux_perte_acceptable?: number | null
          taux_superette?: number | null
        }
        Update: {
          bons_utilisables_commande?: boolean
          deconnexion_auto_heures?: number
          delai_livraison_jours?: number | null
          essence_pa?: number | null
          essence_pv?: number
          gasoil_pa?: number | null
          gasoil_pv?: number
          id?: number
          jours_correction_gerant?: number
          jours_securite?: number | null
          marge_unitaire?: number
          organisation_id?: number
          photo_obligatoire?: boolean
          pompe_inactive_apres?: number
          seuil_rupture?: number
          superette_commission_reelle?: boolean
          superette_stock_initial?: number | null
          taux_gaz?: number | null
          taux_perte_acceptable?: number | null
          taux_superette?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "settings_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: true
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      station_machines: {
        Row: {
          cote: string
          created_at: string
          id: number
          numero: number
          organisation_id: number
          produit_id: number | null
          station_id: number
        }
        ComputedFields: never
        Insert: {
          cote: string
          created_at?: string
          id?: never
          numero: number
          organisation_id?: number
          produit_id?: number | null
          station_id: number
        }
        Update: {
          cote?: string
          created_at?: string
          id?: never
          numero?: number
          organisation_id?: number
          produit_id?: number | null
          station_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "station_machines_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "station_machines_produit_id_fkey"
            columns: ["produit_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "station_machines_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "station_machines_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "station_machines_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "station_machines_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      stations: {
        Row: {
          capacite_essence: number
          capacite_gasoil: number
          compte_bancaire: string | null
          created_at: string | null
          formule: string
          id: number
          loyer_mode_paiement: string | null
          loyer_partie_fixe: number
          loyer_sous_contrat: boolean
          loyer_taux_bons: number
          loyer_taux_volume: number
          marge_bon: number | null
          mobile_money_actif: boolean
          mobile_money_operateurs: string[]
          nom: string
          nombre_machines: number
          organisation_id: number
          seuil_essence: number | null
          seuil_gasoil: number | null
          seuil_gaz: number | null
          seuil_lubrifiant: number | null
          suivi_lub_gaz: string
        }
        ComputedFields: never
        Insert: {
          capacite_essence?: number
          capacite_gasoil?: number
          compte_bancaire?: string | null
          created_at?: string | null
          formule: string
          id?: never
          loyer_mode_paiement?: string | null
          loyer_partie_fixe?: number
          loyer_sous_contrat?: boolean
          loyer_taux_bons?: number
          loyer_taux_volume?: number
          marge_bon?: number | null
          mobile_money_actif?: boolean
          mobile_money_operateurs?: string[]
          nom: string
          nombre_machines?: number
          organisation_id?: number
          seuil_essence?: number | null
          seuil_gasoil?: number | null
          seuil_gaz?: number | null
          seuil_lubrifiant?: number | null
          suivi_lub_gaz?: string
        }
        Update: {
          capacite_essence?: number
          capacite_gasoil?: number
          compte_bancaire?: string | null
          created_at?: string | null
          formule?: string
          id?: never
          loyer_mode_paiement?: string | null
          loyer_partie_fixe?: number
          loyer_sous_contrat?: boolean
          loyer_taux_bons?: number
          loyer_taux_volume?: number
          marge_bon?: number | null
          mobile_money_actif?: boolean
          mobile_money_operateurs?: string[]
          nom?: string
          nombre_machines?: number
          organisation_id?: number
          seuil_essence?: number | null
          seuil_gasoil?: number | null
          seuil_gaz?: number | null
          seuil_lubrifiant?: number | null
          suivi_lub_gaz?: string
        }
        Relationships: [
          {
            foreignKeyName: "stations_formule_fkey"
            columns: ["formule"]
            isOneToOne: false
            referencedRelation: "formules"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "stations_formule_fkey"
            columns: ["formule"]
            isOneToOne: false
            referencedRelation: "v_formules_publiques"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "stations_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_declarations_snapshot: {
        Row: {
          categorie: string
          created_at: string | null
          ecart_initial: number
          id: number
          organisation_id: number
          produit: string
          report_date: string
          station_id: number | null
          stock_declare: number
          stock_theorique_a_la_declaration: number
        }
        ComputedFields: never
        Insert: {
          categorie: string
          created_at?: string | null
          ecart_initial: number
          id?: never
          organisation_id?: number
          produit: string
          report_date: string
          station_id?: number | null
          stock_declare: number
          stock_theorique_a_la_declaration: number
        }
        Update: {
          categorie?: string
          created_at?: string | null
          ecart_initial?: number
          id?: never
          organisation_id?: number
          produit?: string
          report_date?: string
          station_id?: number | null
          stock_declare?: number
          stock_theorique_a_la_declaration?: number
        }
        Relationships: [
          {
            foreignKeyName: "stock_declarations_snapshot_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_declarations_snapshot_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_declarations_snapshot_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "stock_declarations_snapshot_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "stock_declarations_snapshot_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          categorie: string
          created_at: string | null
          created_by: string | null
          date_mouvement: string | null
          detail_saisie: string | null
          facteur_conversion: number | null
          id: number
          note: string | null
          organisation_id: number
          produit: string | null
          qte_saisie: number | null
          quantite: number | null
          ref: string | null
          source: string | null
          station_id: number | null
          type: string
          unite_saisie: string | null
          valeur: number | null
        }
        ComputedFields: never
        Insert: {
          categorie: string
          created_at?: string | null
          created_by?: string | null
          date_mouvement?: string | null
          detail_saisie?: string | null
          facteur_conversion?: number | null
          id?: never
          note?: string | null
          organisation_id?: number
          produit?: string | null
          qte_saisie?: number | null
          quantite?: number | null
          ref?: string | null
          source?: string | null
          station_id?: number | null
          type: string
          unite_saisie?: string | null
          valeur?: number | null
        }
        Update: {
          categorie?: string
          created_at?: string | null
          created_by?: string | null
          date_mouvement?: string | null
          detail_saisie?: string | null
          facteur_conversion?: number | null
          id?: never
          note?: string | null
          organisation_id?: number
          produit?: string | null
          qte_saisie?: number | null
          quantite?: number | null
          ref?: string | null
          source?: string | null
          station_id?: number | null
          type?: string
          unite_saisie?: string | null
          valeur?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "stock_movements_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "stock_movements_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      submissions: {
        Row: {
          created_at: string | null
          created_by: string | null
          id: number
          moment: string
          organisation_id: number
          report_date: string
          station_id: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          id?: never
          moment: string
          organisation_id?: number
          report_date: string
          station_id?: number | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          id?: never
          moment?: string
          organisation_id?: number
          report_date?: string
          station_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "submissions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "submissions_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "submissions_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "submissions_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "submissions_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "submissions_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      superette_depense_lignes: {
        Row: {
          created_at: string | null
          created_by: string | null
          id: number
          montant: number
          nom: string
          organisation_id: number
          prix_unitaire: number
          product_id: number | null
          quantite: number
          report_date: string
          station_id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          id?: never
          montant?: number
          nom: string
          organisation_id?: number
          prix_unitaire?: number
          product_id?: number | null
          quantite?: number
          report_date: string
          station_id: number
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          id?: never
          montant?: number
          nom?: string
          organisation_id?: number
          prix_unitaire?: number
          product_id?: number | null
          quantite?: number
          report_date?: string
          station_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "superette_depense_lignes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "superette_depense_lignes_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "superette_depense_lignes_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "superette_depense_lignes_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "superette_depense_lignes_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "superette_depense_lignes_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      superette_sales: {
        Row: {
          created_at: string | null
          created_by: string | null
          id: number
          montant: number
          nom: string
          organisation_id: number
          prix_vente: number
          product_id: number | null
          quantite: number
          report_date: string
          station_id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          id?: never
          montant?: number
          nom: string
          organisation_id?: number
          prix_vente?: number
          product_id?: number | null
          quantite?: number
          report_date: string
          station_id: number
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          id?: never
          montant?: number
          nom?: string
          organisation_id?: number
          prix_vente?: number
          product_id?: number | null
          quantite?: number
          report_date?: string
          station_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "superette_sales_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "superette_sales_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "superette_sales_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "superette_sales_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "superette_sales_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "superette_sales_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      suppliers: {
        Row: {
          categorie: string | null
          contact: string | null
          created_at: string | null
          id: number
          nom: string
          note: string | null
          organisation_id: number
        }
        ComputedFields: never
        Insert: {
          categorie?: string | null
          contact?: string | null
          created_at?: string | null
          id?: never
          nom: string
          note?: string | null
          organisation_id?: number
        }
        Update: {
          categorie?: string | null
          contact?: string | null
          created_at?: string | null
          id?: never
          nom?: string
          note?: string | null
          organisation_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "suppliers_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      vitrine_contenu: {
        Row: {
          avis1_citation: string | null
          avis1_nom: string | null
          avis1_photo: string | null
          avis1_role: string | null
          avis2_citation: string | null
          avis2_nom: string | null
          avis2_photo: string | null
          avis2_role: string | null
          capital_social: string | null
          directeur_publication: string | null
          duree_conservation_demo: string | null
          email_contact: string | null
          forme_juridique: string | null
          id: number
          pays_code: string | null
          photo_hero: string | null
          photo_pompe: string | null
          raison_sociale: string | null
          rccm_siret: string | null
          siege_social: string | null
          telephone_contact: string | null
          tva_intracom: string | null
          updated_at: string | null
          whatsapp_contact: string | null
        }
        ComputedFields: never
        Insert: {
          avis1_citation?: string | null
          avis1_nom?: string | null
          avis1_photo?: string | null
          avis1_role?: string | null
          avis2_citation?: string | null
          avis2_nom?: string | null
          avis2_photo?: string | null
          avis2_role?: string | null
          capital_social?: string | null
          directeur_publication?: string | null
          duree_conservation_demo?: string | null
          email_contact?: string | null
          forme_juridique?: string | null
          id?: number
          pays_code?: string | null
          photo_hero?: string | null
          photo_pompe?: string | null
          raison_sociale?: string | null
          rccm_siret?: string | null
          siege_social?: string | null
          telephone_contact?: string | null
          tva_intracom?: string | null
          updated_at?: string | null
          whatsapp_contact?: string | null
        }
        Update: {
          avis1_citation?: string | null
          avis1_nom?: string | null
          avis1_photo?: string | null
          avis1_role?: string | null
          avis2_citation?: string | null
          avis2_nom?: string | null
          avis2_photo?: string | null
          avis2_role?: string | null
          capital_social?: string | null
          directeur_publication?: string | null
          duree_conservation_demo?: string | null
          email_contact?: string | null
          forme_juridique?: string | null
          id?: number
          pays_code?: string | null
          photo_hero?: string | null
          photo_pompe?: string | null
          raison_sociale?: string | null
          rccm_siret?: string | null
          siege_social?: string | null
          telephone_contact?: string | null
          tva_intracom?: string | null
          updated_at?: string | null
          whatsapp_contact?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vitrine_contenu_pays_code_fkey"
            columns: ["pays_code"]
            isOneToOne: true
            referencedRelation: "pays"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "vitrine_contenu_pays_code_fkey"
            columns: ["pays_code"]
            isOneToOne: true
            referencedRelation: "v_pays_publics"
            referencedColumns: ["code"]
          },
        ]
      }
    }
    Views: {
      v_alerts: {
        Row: {
          detail: string | null
          gravite: string | null
          report_date: string | null
          station_id: number | null
          type: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_attachments_archivables: {
        Row: {
          categorie: string | null
          id: number | null
          photo_path: string | null
          report_date: string | null
          retention: string | null
          station_id: number | null
        }
        ComputedFields: never
        Insert: {
          categorie?: string | null
          id?: number | null
          photo_path?: string | null
          report_date?: string | null
          retention?: never
          station_id?: number | null
        }
        Update: {
          categorie?: string | null
          id?: number | null
          photo_path?: string | null
          report_date?: string | null
          retention?: never
          station_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "attachments_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attachments_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "attachments_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "attachments_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      v_bons_baisses: {
        Row: {
          baisse: number | null
          commandes_bons: number | null
          loyer_mois: number | null
          prev_cumul: number | null
          report_date: string | null
          station_id: number | null
          total_bon_cumul: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      v_bons_hausses: {
        Row: {
          hausse: number | null
          prev_cumul: number | null
          report_date: string | null
          station_id: number | null
          total_bon_cumul: number | null
          ventes_bon: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      v_commission_commerciale: {
        Row: {
          agent_id: string | null
          commission_montant: number | null
          commission_taux: number | null
          commission_type: string | null
          date_emission: string | null
          facture_id: number | null
          montant_ttc: number | null
          numero: string | null
          organisation_id: number | null
          organisation_nom: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "factures_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organisations_apporte_par_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      v_commission_reelle_mensuelle: {
        Row: {
          commission_gaz: number | null
          commission_gaz_promo: number | null
          commission_lubrifiant: number | null
          mois: string | null
          station_id: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      v_commission_superette_mensuelle: {
        Row: {
          commission_superette: number | null
          mois: string | null
          station_id: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "superette_sales_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "superette_sales_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "superette_sales_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "superette_sales_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      v_compte_bancaire: {
        Row: {
          date_solde: string | null
          solde_actuel: number | null
          solde_initial: number | null
          station_id: number | null
          total_cheques: number | null
          total_depots: number | null
          total_frais: number | null
          total_virements: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "compte_bancaire_solde_initial_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: true
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compte_bancaire_solde_initial_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: true
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "compte_bancaire_solde_initial_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: true
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "compte_bancaire_solde_initial_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: true
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      v_delai_moyen: {
        Row: {
          delai_max: number | null
          delai_min: number | null
          delai_moyen_jours: number | null
          nb_commandes: number | null
          produit: string | null
          station_id: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "fuel_orders_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fuel_orders_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "fuel_orders_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "fuel_orders_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      v_dette_personnel: {
        Row: {
          dernier_remboursement: string | null
          derniere_dette: string | null
          employe_id: string | null
          solde_du: number | null
          total_du: number | null
          total_rembourse: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_ecart_jauge_mensuel: {
        Row: {
          ecart_ess_cumule: number | null
          ecart_gas_cumule: number | null
          mois: string | null
          nb_jours_ess: number | null
          nb_jours_gas: number | null
          station_id: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      v_formules_publiques: {
        Row: {
          description: string | null
          key: string | null
          label: string | null
          mise_en_avant_vitrine: boolean | null
          ordre: number | null
          pays_code: string | null
          points_forts_vitrine: string[] | null
          prix_mensuel: number | null
          promo_active: boolean | null
          promo_annuel: number | null
          promo_debut: string | null
          promo_fin: string | null
          promo_label: string | null
          promo_mensuel: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "formules_prix_pays_pays_code_fkey"
            columns: ["pays_code"]
            isOneToOne: false
            referencedRelation: "pays"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "formules_prix_pays_pays_code_fkey"
            columns: ["pays_code"]
            isOneToOne: false
            referencedRelation: "v_pays_publics"
            referencedColumns: ["code"]
          },
        ]
      }
      v_gaz_etats_bouteilles: {
        Row: {
          consigne_nette_f: number | null
          consignees_circulation: number | null
          pleines_stock: number | null
          station_id: number | null
          taille: string | null
          vides_stock: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_latest_stock: {
        Row: {
          bons_restant: number | null
          bons_utilises_depuis: number | null
          derniere_date: string | null
          ess_stock: number | null
          gas_stock: number | null
          gaz_stock_12: number | null
          gaz_stock_3: number | null
          gaz_stock_38: number | null
          gaz_stock_6: number | null
          lubrifiant_stock: Json | null
          nom: string | null
          seuil_essence: number | null
          seuil_gasoil: number | null
          station_id: number | null
        }
        ComputedFields: never
        Insert: {
          bons_restant?: never
          bons_utilises_depuis?: never
          derniere_date?: never
          ess_stock?: never
          gas_stock?: never
          gaz_stock_12?: never
          gaz_stock_3?: never
          gaz_stock_38?: never
          gaz_stock_6?: never
          lubrifiant_stock?: never
          nom?: string | null
          seuil_essence?: number | null
          seuil_gasoil?: number | null
          station_id?: number | null
        }
        Update: {
          bons_restant?: never
          bons_utilises_depuis?: never
          derniere_date?: never
          ess_stock?: never
          gas_stock?: never
          gaz_stock_12?: never
          gaz_stock_3?: never
          gaz_stock_38?: never
          gaz_stock_6?: never
          lubrifiant_stock?: never
          nom?: string | null
          seuil_essence?: number | null
          seuil_gasoil?: number | null
          station_id?: number | null
        }
        Relationships: []
      }
      v_loyer_mensuel: {
        Row: {
          loyer_fixe: number | null
          loyer_total: number | null
          loyer_variable_bons: number | null
          loyer_variable_volume: number | null
          mois: string | null
          station_id: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      v_order_lead: {
        Row: {
          categorie: string | null
          date_lancement: string | null
          date_reception: string | null
          delai_jours: number | null
          order_id: number | null
          produit: string | null
          station_id: number | null
        }
        ComputedFields: never
        Insert: {
          categorie?: string | null
          date_lancement?: string | null
          date_reception?: never
          delai_jours?: never
          order_id?: number | null
          produit?: string | null
          station_id?: number | null
        }
        Update: {
          categorie?: string | null
          date_lancement?: string | null
          date_reception?: never
          delai_jours?: never
          order_id?: number | null
          produit?: string | null
          station_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "fuel_orders_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fuel_orders_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "fuel_orders_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "fuel_orders_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      v_order_livraison: {
        Row: {
          livre_reel: number | null
          nb_receptions: number | null
          order_id: number | null
          quantite_recue_total: number | null
          station_id: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "order_receptions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "fuel_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_receptions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "v_order_lead"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_receptions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "v_order_reception"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_receptions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "v_pertes_livraison"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_receptions_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_receptions_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "order_receptions_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "order_receptions_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      v_order_reception: {
        Row: {
          categorie: string | null
          complet: boolean | null
          nb_receptions: number | null
          order_id: number | null
          produit: string | null
          quantite_commandee: number | null
          quantite_recue_total: number | null
          reste: number | null
          station_id: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "fuel_orders_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fuel_orders_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "fuel_orders_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "fuel_orders_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      v_pays_publics: {
        Row: {
          code: string | null
          couleur_primaire: string | null
          couleur_sombre: string | null
          devise_symbole: string | null
          indicatif_telephonique: string | null
          legal: Json | null
          logo_inverse: string | null
          logo_principal: string | null
          nom: string | null
          organisme_controle: string | null
          paiement: Json | null
          statut: string | null
          support: Json | null
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          couleur_primaire?: string | null
          couleur_sombre?: string | null
          devise_symbole?: string | null
          indicatif_telephonique?: string | null
          legal?: Json | null
          logo_inverse?: string | null
          logo_principal?: string | null
          nom?: string | null
          organisme_controle?: string | null
          paiement?: Json | null
          statut?: string | null
          support?: Json | null
        }
        Update: {
          code?: string | null
          couleur_primaire?: string | null
          couleur_sombre?: string | null
          devise_symbole?: string | null
          indicatif_telephonique?: string | null
          legal?: Json | null
          logo_inverse?: string | null
          logo_principal?: string | null
          nom?: string | null
          organisme_controle?: string | null
          paiement?: Json | null
          statut?: string | null
          support?: Json | null
        }
        Relationships: []
      }
      v_pertes_livraison: {
        Row: {
          id: number | null
          livre: number | null
          perte_litres: number | null
          perte_montant: number | null
          perte_na_litres: number | null
          perte_na_montant: number | null
          prix_achat: number | null
          produit: string | null
          quantite_commandee: number | null
          report_date: string | null
          seuil_acceptable: number | null
          station_id: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "fuel_orders_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fuel_orders_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "fuel_orders_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "fuel_orders_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      v_pertes_mensuelles: {
        Row: {
          achat_carburant: number | null
          mois: string | null
          nb_livraisons_hors_seuil: number | null
          perte_litres: number | null
          perte_montant: number | null
          perte_na_litres: number | null
          perte_na_montant: number | null
          station_id: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "fuel_orders_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fuel_orders_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "fuel_orders_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "fuel_orders_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      v_pole_recon_jour: {
        Row: {
          couvert: boolean | null
          depense: number | null
          depense_cloture: number | null
          ecart: number | null
          espece: number | null
          nb_cloture: number | null
          pole_groupe: string | null
          recette_cloture: number | null
          report_date: string | null
          station_id: number | null
          verse: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_price_history: {
        Row: {
          ancienne_valeur: number | null
          categorie: string | null
          champ: string | null
          changed_at: string | null
          changed_by: string | null
          changed_by_name: string | null
          id: number | null
          nouvelle_valeur: number | null
          organisation_id: number | null
          produit: string | null
          scope: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "price_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_history_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      v_recette_groupe_jour: {
        Row: {
          depense: number | null
          espece: number | null
          pole_groupe: string | null
          report_date: string | null
          station_id: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_redevances_partenaire: {
        Row: {
          formule: string | null
          mois: string | null
          montant_du: number | null
          nb_stations_actives: number | null
          partenaire_id: string | null
          pays_code: string | null
          redevance_station_mensuelle: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "organisations_pays_code_fkey"
            columns: ["pays_code"]
            isOneToOne: false
            referencedRelation: "pays"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "organisations_pays_code_fkey"
            columns: ["pays_code"]
            isOneToOne: false
            referencedRelation: "v_pays_publics"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "pays_partenaire_id_fkey"
            columns: ["partenaire_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stations_formule_fkey"
            columns: ["formule"]
            isOneToOne: false
            referencedRelation: "formules"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "stations_formule_fkey"
            columns: ["formule"]
            isOneToOne: false
            referencedRelation: "v_formules_publiques"
            referencedColumns: ["key"]
          },
        ]
      }
      v_reorder: {
        Row: {
          commande_en_cours: boolean | null
          commander_maintenant: boolean | null
          conso_jour: number | null
          date_commande_conseillee: string | null
          date_rupture_estimee: string | null
          jours_avant_commande: number | null
          jours_restant: number | null
          lead: number | null
          manque_a_gagner_estime: number | null
          nb_delai: number | null
          nom: string | null
          produit: string | null
          secu: number | null
          seuil_commande_litres: number | null
          station_id: number | null
          stock: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_reorder_produit: {
        Row: {
          cartons_a_commander: number | null
          categorie: string | null
          commande_en_cours: boolean | null
          conditionnement_nom: string | null
          conditionnement_qte: number | null
          conso_moy_jour: number | null
          cout_estimatif: number | null
          dernier_stock_declare: number | null
          freq_jours_sortie: number | null
          prix_achat: number | null
          produit: string | null
          quantite_a_commander: number | null
          station_id: number | null
          stock_cible: number | null
          stock_minimum: number | null
          stock_theorique_actuel: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_report_metrics: {
        Row: {
          ca_carburant: number | null
          cash_declare: number | null
          created_at: string | null
          created_by: string | null
          e_open: number | null
          e_open_next: number | null
          e1: number | null
          e1_m: number | null
          e10: number | null
          e10_m: number | null
          e2: number | null
          e2_m: number | null
          e3: number | null
          e3_m: number | null
          e4: number | null
          e4_m: number | null
          e5: number | null
          e5_m: number | null
          e6: number | null
          e6_m: number | null
          e7: number | null
          e7_m: number | null
          e8: number | null
          e8_m: number | null
          e9: number | null
          e9_m: number | null
          ess_bon: number | null
          ess_espece: number | null
          ess_litres: number | null
          ess_litres_calc: number | null
          ess_litres_retenu: number | null
          ess_pu: number | null
          ess_stock: number | null
          ess_stock_matin: number | null
          g_open: number | null
          g_open_next: number | null
          g1: number | null
          g1_m: number | null
          g10: number | null
          g10_m: number | null
          g2: number | null
          g2_m: number | null
          g3: number | null
          g3_m: number | null
          g4: number | null
          g4_m: number | null
          g5: number | null
          g5_m: number | null
          g6: number | null
          g6_m: number | null
          g7: number | null
          g7_m: number | null
          g8: number | null
          g8_m: number | null
          g9: number | null
          g9_m: number | null
          gas_bon: number | null
          gas_espece: number | null
          gas_litres: number | null
          gas_litres_calc: number | null
          gas_litres_retenu: number | null
          gas_pu: number | null
          gas_stock: number | null
          gas_stock_matin: number | null
          gaz_espece: number | null
          gaz_stock_12: number | null
          gaz_stock_3: number | null
          gaz_stock_38: number | null
          gaz_stock_6: number | null
          gaz_vendu_12: number | null
          gaz_vendu_3: number | null
          gaz_vendu_38: number | null
          gaz_vendu_6: number | null
          id: number | null
          lubrifiant_espece: number | null
          lubrifiant_stock: Json | null
          marge_estimee: number | null
          next_date: string | null
          note: string | null
          report_date: string | null
          station_id: number | null
          superette_espece: number | null
          total_bon_cumul: number | null
          total_depense: number | null
          total_livraisons: number | null
          total_verse: number | null
          ventes_bon: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "daily_reports_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      v_solde_client: {
        Row: {
          client_id: number | null
          dernier_remboursement: string | null
          derniere_depense: string | null
          nom: string | null
          solde_du: number | null
          station_id: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "clients_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clients_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "clients_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "clients_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      v_solde_commission_agent: {
        Row: {
          agent_id: string | null
          solde_du: number | null
          total_du: number | null
          total_verse: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "organisations_apporte_par_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      v_sorties_deduites: {
        Row: {
          categorie: string | null
          entrees: number | null
          produit: string | null
          report_date: string | null
          sortie_deduite: number | null
          station_id: number | null
          stock_jour: number | null
          stock_veille: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_stock_declare_jour: {
        Row: {
          categorie: string | null
          produit: string | null
          q: number | null
          report_date: string | null
          station_id: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_stock_forecast: {
        Row: {
          conso_ess_jour: number | null
          conso_gas_jour: number | null
          ess_stock: number | null
          gas_stock: number | null
          jours_essence: number | null
          jours_gasoil: number | null
          nom: string | null
          seuil_essence: number | null
          seuil_gasoil: number | null
          station_id: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_stock_produits: {
        Row: {
          categorie: string | null
          produit: string | null
          station_id: number | null
          stock: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_stock_recon: {
        Row: {
          deliv_ess: number | null
          deliv_gas: number | null
          e_open: number | null
          e_open_prev: number | null
          ecart_ess: number | null
          ecart_gas: number | null
          ess_attendu: number | null
          ess_litres: number | null
          ess_mouvement: number | null
          ess_prev: number | null
          ess_retenu: number | null
          ess_stock: number | null
          g_open: number | null
          g_open_prev: number | null
          gas_attendu: number | null
          gas_litres: number | null
          gas_mouvement: number | null
          gas_prev: number | null
          gas_retenu: number | null
          gas_stock: number | null
          prev_date: string | null
          report_date: string | null
          station_id: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      v_stock_theorique: {
        Row: {
          categorie: string | null
          date_declare: string | null
          produit: string | null
          station_id: number | null
          stock_declare: number | null
          stock_theorique: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_stock_valeur: {
        Row: {
          categorie: string | null
          station_id: number | null
          valeur: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_superette_sales: {
        Row: {
          montant: number | null
          nom: string | null
          prix_vente: number | null
          product_id: number | null
          produit_statut: string | null
          quantite: number | null
          report_date: string | null
          station_id: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "superette_sales_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "superette_sales_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "superette_sales_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "superette_sales_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "superette_sales_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      v_ventes_mensuelles: {
        Row: {
          ca_carburant: number | null
          commission_carburant: number | null
          jours: number | null
          litres_bon: number | null
          litres_carburant: number | null
          mois: string | null
          recettes_especes: number | null
          recettes_mobile_money: number | null
          station_id: number | null
          total_depense: number | null
          total_livraisons: number | null
          total_verse: number | null
          ventes_bon: number | null
          ventes_gaz: number | null
          ventes_gaz_promo: number | null
          ventes_lubrifiant: number | null
          ventes_superette: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "daily_reports_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      v_verse_groupe: {
        Row: {
          nb_bordereaux: number | null
          periode_debut: string | null
          periode_fin: string | null
          pole_groupe: string | null
          station_id: number | null
          verse: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "deposits_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deposits_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "deposits_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "deposits_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
      v_verse_recon: {
        Row: {
          depense_periode: number | null
          ecart: number | null
          nb_bordereaux: number | null
          periode_debut: string | null
          periode_fin: string | null
          pole_groupe: string | null
          recette_periode: number | null
          station_id: number | null
          verse: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "deposits_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "stations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deposits_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_gaz_etats_bouteilles"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "deposits_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_latest_stock"
            referencedColumns: ["station_id"]
          },
          {
            foreignKeyName: "deposits_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "v_stock_forecast"
            referencedColumns: ["station_id"]
          },
        ]
      }
    }
    Functions: {
      activite_clients_plateforme: {
        Args: { p_limit?: number }
        Returns: {
          action: string
          changed_at: string
          changed_by: string
          changed_by_email: string
          id: number
          new_data: Json
          old_data: Json
          organisation_id: number
          organisation_nom: string
          row_id: string
          station_id: number
          table_name: string
        }[]
      }
      agent_can: { Args: { p_permission: string }; Returns: boolean }
      agent_definir: {
        Args: { p_email: string; p_pays_codes?: string[]; p_role: string }
        Returns: undefined
      }
      agent_pays_visible: { Args: { p_pays_code: string }; Returns: boolean }
      agent_scope_visible: { Args: { p_apporte_par: string }; Returns: boolean }
      annuler_facture: {
        Args: { p_facture: number }
        Returns: {
          created_at: string
          created_by: string | null
          date_emission: string
          designation: string
          devise_symbole: string | null
          emetteur_raison_sociale: string | null
          formule: string
          id: number
          lignes: Json | null
          mode_paiement: string | null
          montant_ht: number
          montant_ttc: number
          montant_tva: number
          numero: string
          organisation_id: number
          paye_le: string | null
          periode_debut: string
          periode_fin: string
          prix_unitaire: number
          quantite: number
          reference_paiement: string | null
          statut: string
          taux_tva: number
        }
        SetofOptions: {
          from: "*"
          to: "factures"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      assign_organisation: {
        Args: { p_org: number; p_profile: string }
        Returns: undefined
      }
      assistance_envoyer: {
        Args: { p_contenu: string; p_demande: number; p_photo?: string }
        Returns: {
          auteur: string | null
          auteur_nom: string | null
          contenu: string
          created_at: string
          de_plateforme: boolean
          demande_id: number
          id: number
          organisation_id: number
          photo_path: string | null
        }
        SetofOptions: {
          from: "*"
          to: "assistance_messages"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      assistance_marquer_lu: { Args: { p_demande: number }; Returns: undefined }
      assistance_ouvrir: {
        Args: {
          p_contenu: string
          p_photo?: string
          p_rappel?: boolean
          p_station?: number
          p_sujet: string
          p_telephone?: string
        }
        Returns: {
          auteur_nom: string | null
          created_at: string
          created_by: string
          dernier_message_at: string
          id: number
          non_lu_client: boolean
          non_lu_plateforme: boolean
          organisation_id: number
          rappel_demande: boolean
          station_id: number | null
          statut: string
          sujet: string
          telephone_rappel: string | null
        }
        SetofOptions: {
          from: "*"
          to: "assistance_demandes"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      assistance_role: { Args: { p_demande: number }; Returns: string }
      assistance_statut: {
        Args: { p_demande: number; p_statut: string }
        Returns: undefined
      }
      bo_activite: {
        Args: { p_jours?: number }
        Returns: {
          jour: string
          nb_organisations: number
          nb_saisies: number
          nb_stations: number
        }[]
      }
      bo_agents: {
        Args: Record<PropertyKey, never>
        Returns: {
          assurance_maladie_fin: string
          cnss_declare: boolean
          commission_taux: number
          commission_type: string
          contrat_fin: string
          contrat_type: string
          email: string
          full_name: string
          id: string
          organisation_id: number
          plateforme_role: string
          salaire_mensuel: number
          visite_medicale_le: string
          visite_medicale_mois: number
        }[]
      }
      bo_agents_partenaire: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          full_name: string
          id: string
          pays_codes: string[]
          plateforme_role: string
        }[]
      }
      bo_commerciaux: {
        Args: Record<PropertyKey, never>
        Returns: {
          full_name: string
          id: string
        }[]
      }
      bo_mrr_mensuel: {
        Args: { p_mois?: number }
        Returns: {
          mois: string
          montant_ht: number
          montant_ttc: number
          nb_factures: number
        }[]
      }
      bo_performance_commerciale: {
        Args: Record<PropertyKey, never>
        Returns: {
          agent_id: string
          full_name: string
          nb_clients: number
          revenu_mensuel: number
          solde_du: number
          total_du: number
          total_verse: number
        }[]
      }
      bo_resultat_organisations: {
        Args: { p_mois?: string }
        Returns: {
          charges: number
          organisation_id: number
          organisation_nom: string
          pays: string
          produits: number
          resultat: number
        }[]
      }
      bo_stations: {
        Args: Record<PropertyKey, never>
        Returns: {
          derniere: string
          etat: string
          formule: string
          n7: number
          organisation_id: number
          organisation_nom: string
          prix_mensuel: number
          station_id: number
          station_nom: string
        }[]
      }
      bo_supervision: {
        Args: Record<PropertyKey, never>
        Returns: {
          abonnement_jusqu_au: string
          accessible: boolean
          apporte_par: string
          code_invitation: string
          created_at: string
          derniere_activite: string
          essai_jusqu_au: string
          formule: string
          id: number
          nb_actives_aujourdhui: number
          nb_alertes: number
          nb_approuves: number
          nb_demandes_ouvertes: number
          nb_en_attente: number
          nb_factures_impayees: number
          nb_stations: number
          nom: string
          pays: string
          revenu_mensuel: number
          statut: string
          total_factures_impayees: number
        }[]
      }
      can_read_photo: { Args: { p_name: string }; Returns: boolean }
      connexions_plateforme: {
        Args: { p_limit?: number }
        Returns: {
          created_at: string
          email_tentative: string
          full_name: string
          id: number
          organisation_nom: string
          raison_echec: string
          succes: boolean
          user_id: string
        }[]
      }
      create_organisation: {
        Args: {
          p_essai?: boolean
          p_formule?: string
          p_nom: string
          p_pays_code?: string
        }
        Returns: {
          abonnement_jusqu_au: string | null
          accepte_inscription_sans_code: boolean
          adresse: string | null
          apporte_par: string | null
          code_invitation: string
          created_at: string
          devise_symbole: string
          essai_jusqu_au: string | null
          formule: string
          id: number
          ifu: string | null
          nom: string
          pays: string
          pays_code: string | null
          statut: string
          taux_impot_resultat: number
          telephone: string | null
          updated_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "organisations"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      current_org_id: { Args: Record<PropertyKey, never>; Returns: number }
      delete_organisation: {
        Args: { p_confirmation: string; p_org: number }
        Returns: string
      }
      detailler_depense_superette: {
        Args: { p_lignes: Json; p_report_date: string; p_station_id: number }
        Returns: undefined
      }
      emettre_facture: {
        Args: { p_debut: string; p_mois?: number; p_org: number }
        Returns: {
          created_at: string
          created_by: string | null
          date_emission: string
          designation: string
          devise_symbole: string | null
          emetteur_raison_sociale: string | null
          formule: string
          id: number
          lignes: Json | null
          mode_paiement: string | null
          montant_ht: number
          montant_ttc: number
          montant_tva: number
          numero: string
          organisation_id: number
          paye_le: string | null
          periode_debut: string
          periode_fin: string
          prix_unitaire: number
          quantite: number
          reference_paiement: string | null
          statut: string
          taux_tva: number
        }
        SetofOptions: {
          from: "*"
          to: "factures"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      encaisser_facture: {
        Args: {
          p_date?: string
          p_facture: number
          p_mode?: string
          p_reference?: string
        }
        Returns: {
          created_at: string
          created_by: string | null
          date_emission: string
          designation: string
          devise_symbole: string | null
          emetteur_raison_sociale: string | null
          formule: string
          id: number
          lignes: Json | null
          mode_paiement: string | null
          montant_ht: number
          montant_ttc: number
          montant_tva: number
          numero: string
          organisation_id: number
          paye_le: string | null
          periode_debut: string
          periode_fin: string
          prix_unitaire: number
          quantite: number
          reference_paiement: string | null
          statut: string
          taux_tva: number
        }
        SetofOptions: {
          from: "*"
          to: "factures"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      enregistrer_saisie_jour: {
        Args: {
          p_deliveries?: Json
          p_deposits?: Json
          p_expenses?: Json
          p_moment: string
          p_payload: Json
          p_report_date: string
          p_set_matin: boolean
          p_snapshot?: Json
          p_station_id: number
          p_superette_cogs?: number
        }
        Returns: undefined
      }
      enregistrer_vente_superette_jour: {
        Args: {
          p_mouvements?: Json
          p_ref?: string
          p_report_date: string
          p_sales?: Json
          p_station_id: number
          p_superette_espece: number
        }
        Returns: undefined
      }
      equipe_emails: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          id: string
        }[]
      }
      has_permission: { Args: { p_key: string }; Returns: boolean }
      has_station_access: { Args: { p_station_id: number }; Returns: boolean }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_agent: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_platform_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      jours_correction_gerant: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      jsonb_carburant_extra_bon: { Args: { j: Json }; Returns: number }
      jsonb_carburant_extra_ca: { Args: { j: Json }; Returns: number }
      jsonb_carburant_extra_espece: { Args: { j: Json }; Returns: number }
      jsonb_carburant_extra_litres: { Args: { j: Json }; Returns: number }
      jsonb_carburant_extra_litres_bon: { Args: { j: Json }; Returns: number }
      mes_permissions_plateforme: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      mois_verrouille: {
        Args: { p_mois: string; p_station_id: number }
        Returns: boolean
      }
      my_accessible_stations: {
        Args: Record<PropertyKey, never>
        Returns: number[]
      }
      my_organisation_id: { Args: Record<PropertyKey, never>; Returns: number }
      my_permissions: { Args: Record<PropertyKey, never>; Returns: string[] }
      my_role: { Args: Record<PropertyKey, never>; Returns: string }
      my_station: { Args: Record<PropertyKey, never>; Returns: number }
      notify_missing: { Args: { p_moment: string }; Returns: undefined }
      organisation_accessible: {
        Args: {
          o: Omit<
            Database["public"]["Tables"]["organisations"]["Row"],
            Database["public"]["Tables"]["organisations"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      partenaire_modifier_pays: {
        Args: {
          p_frais_mise_en_service: number
          p_paiement: Json
          p_pays_code: string
          p_support: Json
        }
        Returns: {
          code: string
          couleur_primaire: string
          couleur_sombre: string
          created_at: string
          devise_symbole: string
          essai_formule: string | null
          essai_jours: number
          frais_mise_en_service: number | null
          fuseau_horaire: string | null
          indicatif_telephonique: string | null
          legal: NonNullable<Json>
          logo_inverse: string | null
          logo_principal: string | null
          nom: string
          organisme_controle: string | null
          paiement: NonNullable<Json>
          partenaire_id: string | null
          prefixe_facture: string | null
          redevance_station_mensuelle: number | null
          statut: string
          support: NonNullable<Json>
          taux_impot_resultat_defaut: number
          taux_tva: number
        }
        SetofOptions: {
          from: "*"
          to: "pays"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      partenaire_modifier_prix: {
        Args: {
          p_formule: string
          p_pays_code: string
          p_prix_mensuel: number
          p_promo_annuel?: number
          p_promo_debut?: string
          p_promo_fin?: string
          p_promo_label?: string
          p_promo_mensuel?: number
        }
        Returns: {
          formule: string
          pays_code: string
          plancher_mensuel: number
          prix_annuel: number | null
          prix_mensuel: number
          promo_annuel: number | null
          promo_debut: string | null
          promo_fin: string | null
          promo_label: string | null
          promo_mensuel: number | null
        }
        SetofOptions: {
          from: "*"
          to: "formules_prix_pays"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      profil_tenant_par_email: {
        Args: { p_email: string }
        Returns: {
          organisation_id: number
          organisation_nom: string
          role: string
        }[]
      }
      purge_attachments_archivables: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      receptionner_commande: {
        Args: {
          p_categorie: string
          p_complet: boolean
          p_cuve_apres: number
          p_cuve_avant: number
          p_detail_saisie?: string
          p_facteur_conversion?: number
          p_montant_paiement?: number
          p_order_cuve_avant: number
          p_order_id: number
          p_photo_path: string
          p_prix_achat: number
          p_produit: string
          p_qte_saisie?: number
          p_quantite_commandee: number
          p_quantite_recue: number
          p_report_date: string
          p_station_id: number
          p_total: number
          p_unite_saisie?: string
        }
        Returns: undefined
      }
      recompute_daily_stock: {
        Args: { p_produit: string; p_report_date: string; p_station_id: number }
        Returns: undefined
      }
      seuil_rentabilite_mois: {
        Args: { p_mois: string; p_station_id: number }
        Returns: number
      }
      station_definir_offre: {
        Args: { p_formule: string; p_station: number }
        Returns: undefined
      }
      switch_organisation: { Args: { p_org: number }; Returns: undefined }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
