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
    PostgrestVersion: "13.0.4"
  }
  public: {
    Tables: {
      activity_goal_settings: {
        Row: {
          active: boolean
          activity_type: Database["public"]["Enums"]["goal_activity_type"]
          applicable: boolean
          created_at: string
          created_by: string | null
          id: string
          notes: string | null
          operational_function: string | null
          period_type: Database["public"]["Enums"]["goal_period_type"]
          role: Database["public"]["Enums"]["app_role"] | null
          target_value: number
          updated_at: string
          updated_by: string | null
          weekdays_only: boolean
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          activity_type: Database["public"]["Enums"]["goal_activity_type"]
          applicable?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          operational_function?: string | null
          period_type: Database["public"]["Enums"]["goal_period_type"]
          role?: Database["public"]["Enums"]["app_role"] | null
          target_value?: number
          updated_at?: string
          updated_by?: string | null
          weekdays_only?: boolean
        }
        Update: {
          active?: boolean
          activity_type?: Database["public"]["Enums"]["goal_activity_type"]
          applicable?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          operational_function?: string | null
          period_type?: Database["public"]["Enums"]["goal_period_type"]
          role?: Database["public"]["Enums"]["app_role"] | null
          target_value?: number
          updated_at?: string
          updated_by?: string | null
          weekdays_only?: boolean
        }
        Relationships: []
      }
      admin_users: {
        Row: {
          created_at: string
          created_by: string | null
          email: string
          id: string
          is_active: boolean
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          email: string
          id?: string
          is_active?: boolean
          user_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          email?: string
          id?: string
          is_active?: boolean
          user_id?: string | null
        }
        Relationships: []
      }
      announcements: {
        Row: {
          active: boolean
          attachment_path: string | null
          author_global: boolean
          category: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          description: string
          ends_on: string
          id: string
          image_path: string | null
          link_url: string | null
          pinned: boolean
          starts_on: string
          target_divisionais: string[]
          target_filial_ids: string[]
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          attachment_path?: string | null
          author_global?: boolean
          category?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string
          ends_on: string
          id?: string
          image_path?: string | null
          link_url?: string | null
          pinned?: boolean
          starts_on?: string
          target_divisionais?: string[]
          target_filial_ids?: string[]
          title: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          attachment_path?: string | null
          author_global?: boolean
          category?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string
          ends_on?: string
          id?: string
          image_path?: string | null
          link_url?: string | null
          pinned?: boolean
          starts_on?: string
          target_divisionais?: string[]
          target_filial_ids?: string[]
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      audit_log: {
        Row: {
          created_at: string | null
          id: string
          new_values: Json | null
          old_values: Json | null
          operation: string
          table_name: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          new_values?: Json | null
          old_values?: Json | null
          operation: string
          table_name: string
          user_id?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          new_values?: Json | null
          old_values?: Json | null
          operation?: string
          table_name?: string
          user_id?: string | null
        }
        Relationships: []
      }
      campaign_clients: {
        Row: {
          campaign_rule_id: string | null
          campaign_trigger_value: number
          client_code: string
          client_name: string
          commitment_value: number
          created_at: string
          filial_id: string | null
          gained_april: number
          gained_june: number
          gained_may: number
          id: string
          invoice_number: string | null
          seller_id: string
          sold_trigger: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          campaign_rule_id?: string | null
          campaign_trigger_value?: number
          client_code: string
          client_name: string
          commitment_value?: number
          created_at?: string
          filial_id?: string | null
          gained_april?: number
          gained_june?: number
          gained_may?: number
          id?: string
          invoice_number?: string | null
          seller_id?: string
          sold_trigger?: string | null
          updated_at?: string
        }
        Update: {
          campaign_rule_id?: string | null
          campaign_trigger_value?: number
          client_code?: string
          client_name?: string
          commitment_value?: number
          created_at?: string
          filial_id?: string | null
          gained_april?: number
          gained_june?: number
          gained_may?: number
          id?: string
          invoice_number?: string | null
          seller_id?: string
          sold_trigger?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_clients_campaign_rule_id_fkey"
            columns: ["campaign_rule_id"]
            isOneToOne: false
            referencedRelation: "campaign_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_clients_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_clients_master: {
        Row: {
          client_code: string
          client_name: string
          created_at: string
          created_by: string | null
          id: string
          source: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_code: string
          client_name: string
          created_at?: string
          created_by?: string | null
          id?: string
          source?: string
          updated_at?: string
        }
        Update: {
          client_code?: string
          client_name?: string
          created_at?: string
          created_by?: string | null
          id?: string
          source?: string
          updated_at?: string
        }
        Relationships: []
      }
      campaign_rules: {
        Row: {
          active: boolean
          campaign_name: string
          commitment_value: number
          created_at: string
          created_by: string | null
          discount_periods: NonNullable<Json>
          end_date: string | null
          gained_april: number
          gained_june: number
          gained_may: number
          id: string
          start_date: string | null
          trigger_max: number | null
          trigger_min: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          campaign_name: string
          commitment_value?: number
          created_at?: string
          created_by?: string | null
          discount_periods?: NonNullable<Json>
          end_date?: string | null
          gained_april?: number
          gained_june?: number
          gained_may?: number
          id?: string
          start_date?: string | null
          trigger_max?: number | null
          trigger_min?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          campaign_name?: string
          commitment_value?: number
          created_at?: string
          created_by?: string | null
          discount_periods?: NonNullable<Json>
          end_date?: string | null
          gained_april?: number
          gained_june?: number
          gained_may?: number
          id?: string
          start_date?: string | null
          trigger_max?: number | null
          trigger_min?: number
          updated_at?: string
        }
        Relationships: []
      }
      client_ai_summaries: {
        Row: {
          attempt: number
          client_key: string
          created_at: string
          error_message: string | null
          fingerprint: string
          gateway_ids: Json | null
          id: string
          model: string
          result: Json | null
          safe_to_retry: boolean
          scope: NonNullable<Json>
          started_at: string
          state: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempt?: number
          client_key: string
          created_at?: string
          error_message?: string | null
          fingerprint: string
          gateway_ids?: Json | null
          id?: string
          model?: string
          result?: Json | null
          safe_to_retry?: boolean
          scope: NonNullable<Json>
          started_at?: string
          state?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          attempt?: number
          client_key?: string
          created_at?: string
          error_message?: string | null
          fingerprint?: string
          gateway_ids?: Json | null
          id?: string
          model?: string
          result?: Json | null
          safe_to_retry?: boolean
          scope?: NonNullable<Json>
          started_at?: string
          state?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      client_equipment: {
        Row: {
          client_code: string | null
          client_name: string
          created_at: string
          created_by: string | null
          filial_id: string | null
          hours: number | null
          id: string
          import_batch_id: string | null
          last_validation_at: string | null
          machine_status: string
          machine_type: string | null
          model: string | null
          observation: string | null
          previous_client_code: string | null
          previous_client_name: string | null
          product_raw: string | null
          puk_status: string | null
          serial_chassis: string | null
          transfer_history: Json | null
          transfer_observation: string | null
          transferred_at: string | null
          transferred_by: string | null
          updated_at: string
          validated_by: string | null
          validation_filial_at: string | null
          validation_filial_id: string | null
          validation_filial_pending: boolean
          validation_filial_source: string | null
          validation_priority: boolean
          validation_priority_reason: string | null
          validation_priority_updated_at: string | null
          validation_source: string | null
          year: number | null
        }
        ComputedFields: never
        Insert: {
          client_code?: string | null
          client_name: string
          created_at?: string
          created_by?: string | null
          filial_id?: string | null
          hours?: number | null
          id?: string
          import_batch_id?: string | null
          last_validation_at?: string | null
          machine_status?: string
          machine_type?: string | null
          model?: string | null
          observation?: string | null
          previous_client_code?: string | null
          previous_client_name?: string | null
          product_raw?: string | null
          puk_status?: string | null
          serial_chassis?: string | null
          transfer_history?: Json | null
          transfer_observation?: string | null
          transferred_at?: string | null
          transferred_by?: string | null
          updated_at?: string
          validated_by?: string | null
          validation_filial_at?: string | null
          validation_filial_id?: string | null
          validation_filial_pending?: boolean
          validation_filial_source?: string | null
          validation_priority?: boolean
          validation_priority_reason?: string | null
          validation_priority_updated_at?: string | null
          validation_source?: string | null
          year?: number | null
        }
        Update: {
          client_code?: string | null
          client_name?: string
          created_at?: string
          created_by?: string | null
          filial_id?: string | null
          hours?: number | null
          id?: string
          import_batch_id?: string | null
          last_validation_at?: string | null
          machine_status?: string
          machine_type?: string | null
          model?: string | null
          observation?: string | null
          previous_client_code?: string | null
          previous_client_name?: string | null
          product_raw?: string | null
          puk_status?: string | null
          serial_chassis?: string | null
          transfer_history?: Json | null
          transfer_observation?: string | null
          transferred_at?: string | null
          transferred_by?: string | null
          updated_at?: string
          validated_by?: string | null
          validation_filial_at?: string | null
          validation_filial_id?: string | null
          validation_filial_pending?: boolean
          validation_filial_source?: string | null
          validation_priority?: boolean
          validation_priority_reason?: string | null
          validation_priority_updated_at?: string | null
          validation_source?: string | null
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "client_equipment_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_equipment_validation_filial_id_fkey"
            columns: ["validation_filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      client_equipment_validation_filial_history: {
        Row: {
          actor_application: string | null
          actor_db_role: string
          actor_process: string
          actor_user_id: string | null
          created_at: string
          equipment_id: string
          event_type: string
          id: string
          import_batch_id: string | null
          new_machine_status: string | null
          new_validation_filial_id: string | null
          old_machine_status: string | null
          old_validation_filial_id: string | null
          operation: string
          origin: string
          pending: boolean
          validation_marked: boolean
        }
        ComputedFields: never
        Insert: {
          actor_application?: string | null
          actor_db_role: string
          actor_process: string
          actor_user_id?: string | null
          created_at?: string
          equipment_id: string
          event_type: string
          id?: string
          import_batch_id?: string | null
          new_machine_status?: string | null
          new_validation_filial_id?: string | null
          old_machine_status?: string | null
          old_validation_filial_id?: string | null
          operation: string
          origin: string
          pending?: boolean
          validation_marked?: boolean
        }
        Update: {
          actor_application?: string | null
          actor_db_role?: string
          actor_process?: string
          actor_user_id?: string | null
          created_at?: string
          equipment_id?: string
          event_type?: string
          id?: string
          import_batch_id?: string | null
          new_machine_status?: string | null
          new_validation_filial_id?: string | null
          old_machine_status?: string | null
          old_validation_filial_id?: string | null
          operation?: string
          origin?: string
          pending?: boolean
          validation_marked?: boolean
        }
        Relationships: []
      }
      clients: {
        Row: {
          archive_reason: string | null
          archived: boolean
          archived_at: string | null
          attachments: string[] | null
          budget_date: string | null
          created_at: string
          created_by: string | null
          email: string
          gallery_date: string | null
          id: string
          name: string
          notes: string | null
          phone: string | null
          preview_date: string | null
          return_date: string | null
          session_date: string | null
          session_type: string | null
          stage: string
          updated_at: string
          voucher_date: string | null
          workflow_status: string | null
        }
        ComputedFields: never
        Insert: {
          archive_reason?: string | null
          archived?: boolean
          archived_at?: string | null
          attachments?: string[] | null
          budget_date?: string | null
          created_at?: string
          created_by?: string | null
          email: string
          gallery_date?: string | null
          id?: string
          name: string
          notes?: string | null
          phone?: string | null
          preview_date?: string | null
          return_date?: string | null
          session_date?: string | null
          session_type?: string | null
          stage?: string
          updated_at?: string
          voucher_date?: string | null
          workflow_status?: string | null
        }
        Update: {
          archive_reason?: string | null
          archived?: boolean
          archived_at?: string | null
          attachments?: string[] | null
          budget_date?: string | null
          created_at?: string
          created_by?: string | null
          email?: string
          gallery_date?: string | null
          id?: string
          name?: string
          notes?: string | null
          phone?: string | null
          preview_date?: string | null
          return_date?: string | null
          session_date?: string | null
          session_type?: string | null
          stage?: string
          updated_at?: string
          voucher_date?: string | null
          workflow_status?: string | null
        }
        Relationships: []
      }
      clients_master: {
        Row: {
          active: boolean
          client_code: string
          client_code_norm: string
          client_code_root: string | null
          client_name: string
          client_name_norm: string
          created_at: string
          establishment_code: string | null
          id: string
          import_batch_id: string | null
          name_conflict: boolean
          name_variants: NonNullable<Json>
          source: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          client_code: string
          client_code_norm: string
          client_code_root?: string | null
          client_name: string
          client_name_norm: string
          created_at?: string
          establishment_code?: string | null
          id?: string
          import_batch_id?: string | null
          name_conflict?: boolean
          name_variants?: NonNullable<Json>
          source?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          client_code?: string
          client_code_norm?: string
          client_code_root?: string | null
          client_name?: string
          client_name_norm?: string
          created_at?: string
          establishment_code?: string | null
          id?: string
          import_batch_id?: string | null
          name_conflict?: boolean
          name_variants?: NonNullable<Json>
          source?: string
          updated_at?: string
        }
        Relationships: []
      }
      commercial_history_transfers: {
        Row: {
          counts: NonNullable<Json>
          created_at: string
          current_holder_id: string
          held_since: string
          id: string
          origin_filial_id: string | null
          origin_filial_nome: string | null
          origin_name: string
          origin_user_id: string
          period_start: string | null
          schedule_conflicts: NonNullable<Json>
          scope_filial_id: string | null
          scope_from: string | null
          scope_role: string | null
          scope_to: string | null
          target_filial_id: string | null
          target_filial_nome: string | null
          target_name: string
          target_user_id: string
          transferred_by: string
          transferred_by_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          counts?: NonNullable<Json>
          created_at?: string
          current_holder_id: string
          held_since?: string
          id?: string
          origin_filial_id?: string | null
          origin_filial_nome?: string | null
          origin_name?: string
          origin_user_id: string
          period_start?: string | null
          schedule_conflicts?: NonNullable<Json>
          scope_filial_id?: string | null
          scope_from?: string | null
          scope_role?: string | null
          scope_to?: string | null
          target_filial_id?: string | null
          target_filial_nome?: string | null
          target_name?: string
          target_user_id: string
          transferred_by: string
          transferred_by_name?: string
          updated_at?: string
        }
        Update: {
          counts?: NonNullable<Json>
          created_at?: string
          current_holder_id?: string
          held_since?: string
          id?: string
          origin_filial_id?: string | null
          origin_filial_nome?: string | null
          origin_name?: string
          origin_user_id?: string
          period_start?: string | null
          schedule_conflicts?: NonNullable<Json>
          scope_filial_id?: string | null
          scope_from?: string | null
          scope_role?: string | null
          scope_to?: string | null
          target_filial_id?: string | null
          target_filial_nome?: string | null
          target_name?: string
          target_user_id?: string
          transferred_by?: string
          transferred_by_name?: string
          updated_at?: string
        }
        Relationships: []
      }
      commercial_sale_credits: {
        Row: {
          amount: number
          corrects_credit_id: string | null
          created_at: string
          id: string
          opportunity_id: string | null
          recorded_by: string | null
          sale_date: string
          seller_id: string
          source: string
          task_id: string
          transfer_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          corrects_credit_id?: string | null
          created_at?: string
          id?: string
          opportunity_id?: string | null
          recorded_by?: string | null
          sale_date: string
          seller_id: string
          source: string
          task_id: string
          transfer_id?: string | null
        }
        Update: {
          amount?: number
          corrects_credit_id?: string | null
          created_at?: string
          id?: string
          opportunity_id?: string | null
          recorded_by?: string | null
          sale_date?: string
          seller_id?: string
          source?: string
          task_id?: string
          transfer_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "commercial_sale_credits_corrects_credit_id_fkey"
            columns: ["corrects_credit_id"]
            isOneToOne: false
            referencedRelation: "commercial_sale_credits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commercial_sale_credits_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "opportunities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commercial_sale_credits_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commercial_sale_credits_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "commercial_history_transfers"
            referencedColumns: ["id"]
          },
        ]
      }
      equipment_import_log: {
        Row: {
          batch_id: string
          created_at: string
          executed_by: string | null
          executed_by_email: string | null
          id: string
          notes: string | null
          rows_inserted: number
          source: string | null
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          created_at?: string
          executed_by?: string | null
          executed_by_email?: string | null
          id?: string
          notes?: string | null
          rows_inserted?: number
          source?: string | null
        }
        Update: {
          batch_id?: string
          created_at?: string
          executed_by?: string | null
          executed_by_email?: string | null
          id?: string
          notes?: string | null
          rows_inserted?: number
          source?: string | null
        }
        Relationships: []
      }
      equipment_regularization_batches: {
        Row: {
          applied_at: string | null
          applied_by: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          created_at: string
          created_by: string | null
          document_date: string
          email_message: string | null
          email_subject: string | null
          generated_at: string
          header_city: string
          header_state: string
          history: NonNullable<Json>
          id: string
          notes: string | null
          pdf_generated_at: string | null
          pdf_generated_by: string | null
          pmp_number: string | null
          provider_message_id: string | null
          recipient_email: string | null
          recipient_name: string | null
          recipients: string[] | null
          send_attempts: number
          send_error: string | null
          send_status: string
          sent_at: string | null
          sent_by: string | null
          signer_name: string
          signer_role: string
          status: string
          updated_at: string
          validation_started_at: string | null
          validation_started_by: string | null
        }
        ComputedFields: never
        Insert: {
          applied_at?: string | null
          applied_by?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          created_by?: string | null
          document_date?: string
          email_message?: string | null
          email_subject?: string | null
          generated_at?: string
          header_city: string
          header_state: string
          history?: NonNullable<Json>
          id?: string
          notes?: string | null
          pdf_generated_at?: string | null
          pdf_generated_by?: string | null
          pmp_number?: string | null
          provider_message_id?: string | null
          recipient_email?: string | null
          recipient_name?: string | null
          recipients?: string[] | null
          send_attempts?: number
          send_error?: string | null
          send_status?: string
          sent_at?: string | null
          sent_by?: string | null
          signer_name: string
          signer_role?: string
          status?: string
          updated_at?: string
          validation_started_at?: string | null
          validation_started_by?: string | null
        }
        Update: {
          applied_at?: string | null
          applied_by?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          created_by?: string | null
          document_date?: string
          email_message?: string | null
          email_subject?: string | null
          generated_at?: string
          header_city?: string
          header_state?: string
          history?: NonNullable<Json>
          id?: string
          notes?: string | null
          pdf_generated_at?: string | null
          pdf_generated_by?: string | null
          pmp_number?: string | null
          provider_message_id?: string | null
          recipient_email?: string | null
          recipient_name?: string | null
          recipients?: string[] | null
          send_attempts?: number
          send_error?: string | null
          send_status?: string
          sent_at?: string | null
          sent_by?: string | null
          signer_name?: string
          signer_role?: string
          status?: string
          updated_at?: string
          validation_started_at?: string | null
          validation_started_by?: string | null
        }
        Relationships: []
      }
      equipment_regularization_items: {
        Row: {
          batch_id: string
          city: string | null
          client_code: string | null
          client_name: string | null
          created_at: string
          dealer_location: string | null
          destination_client_code: string | null
          destination_client_name: string | null
          equipment_id: string
          expiration_date: string | null
          filial_id: string | null
          id: string
          machine_situation: string
          model: string | null
          new_situation: string | null
          notes: string | null
          pmp_number: string | null
          regularized_at: string | null
          regularized_by: string | null
          removed_at: string | null
          removed_by: string | null
          removed_reason: string | null
          responsible_account: string | null
          serial_chassis: string | null
          state: string | null
          updated_at: string
          year: number | null
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          city?: string | null
          client_code?: string | null
          client_name?: string | null
          created_at?: string
          dealer_location?: string | null
          destination_client_code?: string | null
          destination_client_name?: string | null
          equipment_id: string
          expiration_date?: string | null
          filial_id?: string | null
          id?: string
          machine_situation: string
          model?: string | null
          new_situation?: string | null
          notes?: string | null
          pmp_number?: string | null
          regularized_at?: string | null
          regularized_by?: string | null
          removed_at?: string | null
          removed_by?: string | null
          removed_reason?: string | null
          responsible_account?: string | null
          serial_chassis?: string | null
          state?: string | null
          updated_at?: string
          year?: number | null
        }
        Update: {
          batch_id?: string
          city?: string | null
          client_code?: string | null
          client_name?: string | null
          created_at?: string
          dealer_location?: string | null
          destination_client_code?: string | null
          destination_client_name?: string | null
          equipment_id?: string
          expiration_date?: string | null
          filial_id?: string | null
          id?: string
          machine_situation?: string
          model?: string | null
          new_situation?: string | null
          notes?: string | null
          pmp_number?: string | null
          regularized_at?: string | null
          regularized_by?: string | null
          removed_at?: string | null
          removed_by?: string | null
          removed_reason?: string | null
          responsible_account?: string | null
          serial_chassis?: string | null
          state?: string | null
          updated_at?: string
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "equipment_regularization_items_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "equipment_regularization_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipment_regularization_items_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "client_equipment"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipment_regularization_items_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      filiais: {
        Row: {
          created_at: string
          id: string
          nome: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          nome: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          nome?: string
          updated_at?: string
        }
        Relationships: []
      }
      historical_users: {
        Row: {
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          email: string | null
          filial_id: string | null
          name: string
          role: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          email?: string | null
          filial_id?: string | null
          name: string
          role?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          email?: string | null
          filial_id?: string | null
          name?: string
          role?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "historical_users_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      jd_audit_imports: {
        Row: {
          concluded_at: string | null
          created_at: string
          filename: string
          id: string
          imported_by: string
          processadas: number
          qtd_duplicado: number
          qtd_ok: number
          qtd_sem_chassi: number
          sheet_name: string
          status: string
          total_linhas: number
        }
        ComputedFields: never
        Insert: {
          concluded_at?: string | null
          created_at?: string
          filename: string
          id?: string
          imported_by: string
          processadas?: number
          qtd_duplicado?: number
          qtd_ok?: number
          qtd_sem_chassi?: number
          sheet_name: string
          status?: string
          total_linhas: number
        }
        Update: {
          concluded_at?: string | null
          created_at?: string
          filename?: string
          id?: string
          imported_by?: string
          processadas?: number
          qtd_duplicado?: number
          qtd_ok?: number
          qtd_sem_chassi?: number
          sheet_name?: string
          status?: string
          total_linhas?: number
        }
        Relationships: []
      }
      jd_audit_rows: {
        Row: {
          chassi_normalizado: string
          chassi_original: string
          created_at: string
          id: string
          import_id: string
          row_number: number
          status: string | null
          task_id: string
        }
        ComputedFields: never
        Insert: {
          chassi_normalizado?: string
          chassi_original?: string
          created_at?: string
          id?: string
          import_id: string
          row_number: number
          status?: string | null
          task_id: string
        }
        Update: {
          chassi_normalizado?: string
          chassi_original?: string
          created_at?: string
          id?: string
          import_id?: string
          row_number?: number
          status?: string | null
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "jd_audit_rows_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "jd_audit_imports"
            referencedColumns: ["id"]
          },
        ]
      }
      jd_chassis_base: {
        Row: {
          batch_id: string
          chassi_normalizado: string
          chassi_original: string
          created_at: string
          id: string
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          chassi_normalizado: string
          chassi_original: string
          created_at?: string
          id?: string
        }
        Update: {
          batch_id?: string
          chassi_normalizado?: string
          chassi_original?: string
          created_at?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "jd_chassis_base_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "jd_chassis_import_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      jd_chassis_import_batches: {
        Row: {
          concluded_at: string | null
          created_at: string
          duplicados: number
          filename: string
          id: string
          imported_by: string
          invalidos: number
          novos: number
          processadas: number
          status: string
          total_linhas: number
        }
        ComputedFields: never
        Insert: {
          concluded_at?: string | null
          created_at?: string
          duplicados?: number
          filename: string
          id?: string
          imported_by: string
          invalidos?: number
          novos?: number
          processadas?: number
          status?: string
          total_linhas?: number
        }
        Update: {
          concluded_at?: string | null
          created_at?: string
          duplicados?: number
          filename?: string
          id?: string
          imported_by?: string
          invalidos?: number
          novos?: number
          processadas?: number
          status?: string
          total_linhas?: number
        }
        Relationships: []
      }
      notification_dispatch_log: {
        Row: {
          channel: string
          created_at: string
          email: string | null
          error: string | null
          id: string
          is_test: boolean
          kind: string
          notification_id: string | null
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          channel: string
          created_at?: string
          email?: string | null
          error?: string | null
          id?: string
          is_test?: boolean
          kind: string
          notification_id?: string | null
          status: string
          user_id?: string | null
        }
        Update: {
          channel?: string
          created_at?: string
          email?: string | null
          error?: string | null
          id?: string
          is_test?: boolean
          kind?: string
          notification_id?: string | null
          status?: string
          user_id?: string | null
        }
        Relationships: []
      }
      notification_settings: {
        Row: {
          criteria: NonNullable<Json>
          email_enabled: boolean
          id: number
          internal_enabled: boolean
          recipients: NonNullable<Json>
          schedules: NonNullable<Json>
          sender_email: string | null
          timezone: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          criteria?: NonNullable<Json>
          email_enabled?: boolean
          id?: number
          internal_enabled?: boolean
          recipients?: NonNullable<Json>
          schedules?: NonNullable<Json>
          sender_email?: string | null
          timezone?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          criteria?: NonNullable<Json>
          email_enabled?: boolean
          id?: number
          internal_enabled?: boolean
          recipients?: NonNullable<Json>
          schedules?: NonNullable<Json>
          sender_email?: string | null
          timezone?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      notifications: {
        Row: {
          created_at: string
          dedupe_key: string
          email_status: string | null
          emailed_at: string | null
          id: string
          is_test: boolean
          kind: string
          link: string
          payload: NonNullable<Json>
          read_at: string | null
          scope: string
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dedupe_key: string
          email_status?: string | null
          emailed_at?: string | null
          id?: string
          is_test?: boolean
          kind: string
          link?: string
          payload: NonNullable<Json>
          read_at?: string | null
          scope?: string
          title: string
          user_id: string
        }
        Update: {
          created_at?: string
          dedupe_key?: string
          email_status?: string | null
          emailed_at?: string | null
          id?: string
          is_test?: boolean
          kind?: string
          link?: string
          payload?: NonNullable<Json>
          read_at?: string | null
          scope?: string
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      opportunities: {
        Row: {
          cliente_nome: string
          created_at: string
          data_criacao: string
          data_fechamento: string | null
          filial: string
          id: string
          status: string
          task_id: string
          updated_at: string
          valor_total_oportunidade: number
          valor_venda_fechada: number
        }
        ComputedFields: never
        Insert: {
          cliente_nome: string
          created_at?: string
          data_criacao?: string
          data_fechamento?: string | null
          filial: string
          id?: string
          status?: string
          task_id: string
          updated_at?: string
          valor_total_oportunidade?: number
          valor_venda_fechada?: number
        }
        Update: {
          cliente_nome?: string
          created_at?: string
          data_criacao?: string
          data_fechamento?: string | null
          filial?: string
          id?: string
          status?: string
          task_id?: string
          updated_at?: string
          valor_total_oportunidade?: number
          valor_venda_fechada?: number
        }
        Relationships: [
          {
            foreignKeyName: "fk_opportunities_task"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      opportunities_backup_oct2025: {
        Row: {
          cliente_nome: string | null
          created_at: string | null
          data_criacao: string | null
          data_fechamento: string | null
          filial: string | null
          id: string | null
          status: string | null
          task_id: string | null
          updated_at: string | null
          valor_total_oportunidade: number | null
          valor_venda_fechada: number | null
        }
        ComputedFields: never
        Insert: {
          cliente_nome?: string | null
          created_at?: string | null
          data_criacao?: string | null
          data_fechamento?: string | null
          filial?: string | null
          id?: string | null
          status?: string | null
          task_id?: string | null
          updated_at?: string | null
          valor_total_oportunidade?: number | null
          valor_venda_fechada?: number | null
        }
        Update: {
          cliente_nome?: string | null
          created_at?: string | null
          data_criacao?: string | null
          data_fechamento?: string | null
          filial?: string | null
          id?: string | null
          status?: string | null
          task_id?: string | null
          updated_at?: string | null
          valor_total_oportunidade?: number | null
          valor_venda_fechada?: number | null
        }
        Relationships: []
      }
      opportunity_items: {
        Row: {
          created_at: string
          id: string
          opportunity_id: string
          preco_unit: number
          produto: string
          qtd_ofertada: number
          qtd_vendida: number
          sku: string | null
          subtotal_ofertado: number | null
          subtotal_vendido: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          opportunity_id: string
          preco_unit: number
          produto: string
          qtd_ofertada: number
          qtd_vendida?: number
          sku?: string | null
          subtotal_ofertado?: never
          subtotal_vendido?: never
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          opportunity_id?: string
          preco_unit?: number
          produto?: string
          qtd_ofertada?: number
          qtd_vendida?: number
          sku?: string | null
          subtotal_ofertado?: never
          subtotal_vendido?: never
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_opportunity_items_opportunity"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "opportunities"
            referencedColumns: ["id"]
          },
        ]
      }
      opportunity_items_backup_oct2025: {
        Row: {
          created_at: string | null
          id: string | null
          opportunity_id: string | null
          preco_unit: number | null
          produto: string | null
          qtd_ofertada: number | null
          qtd_vendida: number | null
          sku: string | null
          subtotal_ofertado: number | null
          subtotal_vendido: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string | null
          opportunity_id?: string | null
          preco_unit?: number | null
          produto?: string | null
          qtd_ofertada?: number | null
          qtd_vendida?: number | null
          sku?: string | null
          subtotal_ofertado?: number | null
          subtotal_vendido?: number | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string | null
          opportunity_id?: string | null
          preco_unit?: number | null
          produto?: string | null
          qtd_ofertada?: number | null
          qtd_vendida?: number | null
          sku?: string | null
          subtotal_ofertado?: number | null
          subtotal_vendido?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      parque_validation_filial_config: {
        Row: {
          enforce_required: boolean
          id: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          enforce_required?: boolean
          id?: boolean
          updated_at?: string
        }
        Update: {
          enforce_required?: boolean
          id?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      pops_client_assignments: {
        Row: {
          assigned_by: string | null
          client_name: string | null
          created_at: string
          id: string
          notes: string | null
          pops_client_code: string
          pops_client_code_norm: string
          program_id: string
          rac_user_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_by?: string | null
          client_name?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          pops_client_code: string
          pops_client_code_norm: string
          program_id: string
          rac_user_id: string
          updated_at?: string
        }
        Update: {
          assigned_by?: string | null
          client_name?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          pops_client_code?: string
          pops_client_code_norm?: string
          program_id?: string
          rac_user_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pops_client_assignments_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "pops_programs"
            referencedColumns: ["id"]
          },
        ]
      }
      pops_import_batches: {
        Row: {
          column_map: NonNullable<Json>
          confirmed_at: string | null
          confirmed_by: string | null
          counts: NonNullable<Json>
          created_at: string
          created_by: string | null
          file_name: string
          id: string
          notes: string | null
          program_id: string
          status: Database["public"]["Enums"]["pops_import_status"]
          total_rows: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          column_map?: NonNullable<Json>
          confirmed_at?: string | null
          confirmed_by?: string | null
          counts?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          file_name: string
          id?: string
          notes?: string | null
          program_id: string
          status?: Database["public"]["Enums"]["pops_import_status"]
          total_rows?: number
          updated_at?: string
        }
        Update: {
          column_map?: NonNullable<Json>
          confirmed_at?: string | null
          confirmed_by?: string | null
          counts?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          file_name?: string
          id?: string
          notes?: string | null
          program_id?: string
          status?: Database["public"]["Enums"]["pops_import_status"]
          total_rows?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pops_import_batches_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "pops_programs"
            referencedColumns: ["id"]
          },
        ]
      }
      pops_import_rows: {
        Row: {
          batch_id: string
          candidates: NonNullable<Json>
          client_code_divergence: boolean
          client_name: string | null
          confirmed_machine_id: string | null
          created_at: string
          dealer_location: string | null
          id: string
          manufacture_year: string | null
          match_reason: string | null
          match_score: number | null
          match_status: Database["public"]["Enums"]["pops_match_status"]
          matched_equipment_id: string | null
          model: string | null
          park_client_code: string | null
          park_client_name: string | null
          park_filial_id: string | null
          park_model: string | null
          park_serial: string | null
          platform: string | null
          pops_client_code: string | null
          pops_client_code_norm: string | null
          product_series: string | null
          raw: NonNullable<Json>
          resolution: Database["public"]["Enums"]["pops_row_resolution"]
          resolved_at: string | null
          resolved_by: string | null
          review_notes: string | null
          row_number: number
          serial_norm: string | null
          serial_number: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          candidates?: NonNullable<Json>
          client_code_divergence?: boolean
          client_name?: string | null
          confirmed_machine_id?: string | null
          created_at?: string
          dealer_location?: string | null
          id?: string
          manufacture_year?: string | null
          match_reason?: string | null
          match_score?: number | null
          match_status?: Database["public"]["Enums"]["pops_match_status"]
          matched_equipment_id?: string | null
          model?: string | null
          park_client_code?: string | null
          park_client_name?: string | null
          park_filial_id?: string | null
          park_model?: string | null
          park_serial?: string | null
          platform?: string | null
          pops_client_code?: string | null
          pops_client_code_norm?: never
          product_series?: string | null
          raw?: NonNullable<Json>
          resolution?: Database["public"]["Enums"]["pops_row_resolution"]
          resolved_at?: string | null
          resolved_by?: string | null
          review_notes?: string | null
          row_number: number
          serial_norm?: never
          serial_number?: string | null
          updated_at?: string
        }
        Update: {
          batch_id?: string
          candidates?: NonNullable<Json>
          client_code_divergence?: boolean
          client_name?: string | null
          confirmed_machine_id?: string | null
          created_at?: string
          dealer_location?: string | null
          id?: string
          manufacture_year?: string | null
          match_reason?: string | null
          match_score?: number | null
          match_status?: Database["public"]["Enums"]["pops_match_status"]
          matched_equipment_id?: string | null
          model?: string | null
          park_client_code?: string | null
          park_client_name?: string | null
          park_filial_id?: string | null
          park_model?: string | null
          park_serial?: string | null
          platform?: string | null
          pops_client_code?: string | null
          pops_client_code_norm?: never
          product_series?: string | null
          raw?: NonNullable<Json>
          resolution?: Database["public"]["Enums"]["pops_row_resolution"]
          resolved_at?: string | null
          resolved_by?: string | null
          review_notes?: string | null
          row_number?: number
          serial_norm?: never
          serial_number?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pops_import_rows_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "pops_import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pops_import_rows_confirmed_machine_id_fkey"
            columns: ["confirmed_machine_id"]
            isOneToOne: false
            referencedRelation: "pops_machines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pops_import_rows_matched_equipment_id_fkey"
            columns: ["matched_equipment_id"]
            isOneToOne: false
            referencedRelation: "client_equipment"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pops_import_rows_park_filial_id_fkey"
            columns: ["park_filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      pops_location_mapping: {
        Row: {
          active: boolean
          created_at: string
          dealer_location: string
          dealer_location_norm: string
          filial_id: string | null
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          dealer_location: string
          dealer_location_norm: string
          filial_id?: string | null
          id?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          dealer_location?: string
          dealer_location_norm?: string
          filial_id?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pops_location_mapping_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      pops_machines: {
        Row: {
          active: boolean
          client_key: string | null
          created_at: string
          created_by: string | null
          deactivated_at: string | null
          deactivated_by: string | null
          deactivation_reason: string | null
          equipment_id: string | null
          executed_at: string | null
          executed_by: string | null
          final_service_id: string | null
          id: string
          import_batch_id: string | null
          import_row_id: string | null
          last_activity_at: string | null
          link_status: string
          notes: string | null
          os_number: string | null
          pops_client_code: string | null
          pops_client_code_norm: string | null
          pops_client_name: string | null
          pops_client_name_norm: string | null
          pops_dealer_location: string | null
          pops_filial_id: string | null
          pops_filial_pendente: boolean
          pops_manufacture_year: string | null
          pops_model: string | null
          pops_platform: string | null
          pops_product_series: string | null
          pops_serial: string | null
          pops_serial_norm: string | null
          program_id: string
          responsible_user_id: string | null
          source: string
          status: Database["public"]["Enums"]["pops_machine_status"]
          transfer_divergence: boolean
          transfer_divergence_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          client_key?: string | null
          created_at?: string
          created_by?: string | null
          deactivated_at?: string | null
          deactivated_by?: string | null
          deactivation_reason?: string | null
          equipment_id?: string | null
          executed_at?: string | null
          executed_by?: string | null
          final_service_id?: string | null
          id?: string
          import_batch_id?: string | null
          import_row_id?: string | null
          last_activity_at?: string | null
          link_status?: string
          notes?: string | null
          os_number?: string | null
          pops_client_code?: string | null
          pops_client_code_norm?: string | null
          pops_client_name?: string | null
          pops_client_name_norm?: string | null
          pops_dealer_location?: string | null
          pops_filial_id?: string | null
          pops_filial_pendente?: boolean
          pops_manufacture_year?: string | null
          pops_model?: string | null
          pops_platform?: string | null
          pops_product_series?: string | null
          pops_serial?: string | null
          pops_serial_norm?: string | null
          program_id: string
          responsible_user_id?: string | null
          source?: string
          status?: Database["public"]["Enums"]["pops_machine_status"]
          transfer_divergence?: boolean
          transfer_divergence_at?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          client_key?: string | null
          created_at?: string
          created_by?: string | null
          deactivated_at?: string | null
          deactivated_by?: string | null
          deactivation_reason?: string | null
          equipment_id?: string | null
          executed_at?: string | null
          executed_by?: string | null
          final_service_id?: string | null
          id?: string
          import_batch_id?: string | null
          import_row_id?: string | null
          last_activity_at?: string | null
          link_status?: string
          notes?: string | null
          os_number?: string | null
          pops_client_code?: string | null
          pops_client_code_norm?: string | null
          pops_client_name?: string | null
          pops_client_name_norm?: string | null
          pops_dealer_location?: string | null
          pops_filial_id?: string | null
          pops_filial_pendente?: boolean
          pops_manufacture_year?: string | null
          pops_model?: string | null
          pops_platform?: string | null
          pops_product_series?: string | null
          pops_serial?: string | null
          pops_serial_norm?: string | null
          program_id?: string
          responsible_user_id?: string | null
          source?: string
          status?: Database["public"]["Enums"]["pops_machine_status"]
          transfer_divergence?: boolean
          transfer_divergence_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pops_machines_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "client_equipment"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pops_machines_final_service_id_fkey"
            columns: ["final_service_id"]
            isOneToOne: false
            referencedRelation: "pops_services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pops_machines_import_row_id_fkey"
            columns: ["import_row_id"]
            isOneToOne: false
            referencedRelation: "pops_import_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pops_machines_pops_filial_id_fkey"
            columns: ["pops_filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pops_machines_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "pops_programs"
            referencedColumns: ["id"]
          },
        ]
      }
      pops_programs: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          end_date: string
          goal_machines: number
          id: string
          name: string
          notes: string | null
          start_date: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          end_date: string
          goal_machines?: number
          id?: string
          name: string
          notes?: string | null
          start_date: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          end_date?: string
          goal_machines?: number
          id?: string
          name?: string
          notes?: string | null
          start_date?: string
          updated_at?: string
        }
        Relationships: []
      }
      pops_services: {
        Row: {
          active: boolean
          code: string
          created_at: string
          created_by: string | null
          id: string
          name: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      products: {
        Row: {
          category: string
          created_at: string
          id: string
          name: string
          observations: string | null
          photos: string[] | null
          price: number | null
          quantity: number | null
          response_notes: string | null
          response_status: string | null
          selected: boolean | null
          task_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          id?: string
          name: string
          observations?: string | null
          photos?: string[] | null
          price?: number | null
          quantity?: number | null
          response_notes?: string | null
          response_status?: string | null
          selected?: boolean | null
          task_id: string
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          name?: string
          observations?: string | null
          photos?: string[] | null
          price?: number | null
          quantity?: number | null
          response_notes?: string | null
          response_status?: string | null
          selected?: boolean | null
          task_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_products_task"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      products_backup_oct2025: {
        Row: {
          category: string | null
          created_at: string | null
          id: string | null
          name: string | null
          observations: string | null
          photos: string[] | null
          price: number | null
          quantity: number | null
          selected: boolean | null
          task_id: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string | null
          id?: string | null
          name?: string | null
          observations?: string | null
          photos?: string[] | null
          price?: number | null
          quantity?: number | null
          selected?: boolean | null
          task_id?: string | null
          updated_at?: string | null
        }
        Update: {
          category?: string | null
          created_at?: string | null
          id?: string | null
          name?: string | null
          observations?: string | null
          photos?: string[] | null
          price?: number | null
          quantity?: number | null
          selected?: boolean | null
          task_id?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          approval_status: string
          avatar: string | null
          created_at: string
          deactivated_at: string | null
          deactivated_by: string | null
          email: string
          employment_status: Database["public"]["Enums"]["employment_status"]
          filial_id: string | null
          id: string
          name: string
          pm_registration: string | null
          registration_date: string | null
          role: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          approval_status?: string
          avatar?: string | null
          created_at?: string
          deactivated_at?: string | null
          deactivated_by?: string | null
          email: string
          employment_status?: Database["public"]["Enums"]["employment_status"]
          filial_id?: string | null
          id?: string
          name: string
          pm_registration?: string | null
          registration_date?: string | null
          role: string
          updated_at?: string
          user_id: string
        }
        Update: {
          approval_status?: string
          avatar?: string | null
          created_at?: string
          deactivated_at?: string | null
          deactivated_by?: string | null
          email?: string
          employment_status?: Database["public"]["Enums"]["employment_status"]
          filial_id?: string | null
          id?: string
          name?: string
          pm_registration?: string | null
          registration_date?: string | null
          role?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_profiles_filial"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      projection_entries: {
        Row: {
          ano: number
          com_risco: number
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          deletion_reason: string | null
          filial_id: string
          id: string
          mes: number
          observacao: string | null
          sem_risco: number
          semana: number
          updated_at: string
          updated_by: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          ano: number
          com_risco: number
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          deletion_reason?: string | null
          filial_id: string
          id?: string
          mes: number
          observacao?: string | null
          sem_risco: number
          semana: number
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Update: {
          ano?: number
          com_risco?: number
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          deletion_reason?: string | null
          filial_id?: string
          id?: string
          mes?: number
          observacao?: string | null
          sem_risco?: number
          semana?: number
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "projection_entries_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      projection_entry_history: {
        Row: {
          acao: string
          ano: number
          changed_at: string
          changed_by: string | null
          com_risco: number
          deletion_reason: string | null
          entry_id: string
          entry_snapshot: Json | null
          filial_id: string
          id: string
          mes: number
          observacao: string | null
          sem_risco: number
          semana: number
        }
        ComputedFields: never
        Insert: {
          acao: string
          ano: number
          changed_at?: string
          changed_by?: string | null
          com_risco: number
          deletion_reason?: string | null
          entry_id: string
          entry_snapshot?: Json | null
          filial_id: string
          id?: string
          mes: number
          observacao?: string | null
          sem_risco: number
          semana: number
        }
        Update: {
          acao?: string
          ano?: number
          changed_at?: string
          changed_by?: string | null
          com_risco?: number
          deletion_reason?: string | null
          entry_id?: string
          entry_snapshot?: Json | null
          filial_id?: string
          id?: string
          mes?: number
          observacao?: string | null
          sem_risco?: number
          semana?: number
        }
        Relationships: [
          {
            foreignKeyName: "projection_entry_history_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "projection_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      projection_filial_divisional: {
        Row: {
          created_at: string
          divisional: string | null
          filial_id: string
          incluida: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          divisional?: string | null
          filial_id: string
          incluida?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          divisional?: string | null
          filial_id?: string
          incluida?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "projection_filial_divisional_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: true
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      projection_goal_history: {
        Row: {
          ano: number
          changed_at: string
          changed_by: string | null
          filial_id: string
          goal_id: string
          id: string
          mes: number
          meta_anterior: number | null
          meta_nova: number
          origem: string
        }
        ComputedFields: never
        Insert: {
          ano: number
          changed_at?: string
          changed_by?: string | null
          filial_id: string
          goal_id: string
          id?: string
          mes: number
          meta_anterior?: number | null
          meta_nova: number
          origem?: string
        }
        Update: {
          ano?: number
          changed_at?: string
          changed_by?: string | null
          filial_id?: string
          goal_id?: string
          id?: string
          mes?: number
          meta_anterior?: number | null
          meta_nova?: number
          origem?: string
        }
        Relationships: [
          {
            foreignKeyName: "projection_goal_history_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "projection_goals"
            referencedColumns: ["id"]
          },
        ]
      }
      projection_goals: {
        Row: {
          ano: number
          created_at: string
          created_by: string | null
          filial_id: string
          id: string
          mes: number
          meta: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          ano: number
          created_at?: string
          created_by?: string | null
          filial_id: string
          id?: string
          mes: number
          meta: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          ano?: number
          created_at?: string
          created_by?: string | null
          filial_id?: string
          id?: string
          mes?: number
          meta?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "projection_goals_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      rac_generation_failures: {
        Row: {
          attempts: number
          created_at: string
          error_message: string | null
          error_state: string | null
          id: string
          last_attempt_at: string
          resolved_at: string | null
          source_id: string
          source_type: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          error_message?: string | null
          error_state?: string | null
          id?: string
          last_attempt_at?: string
          resolved_at?: string | null
          source_id: string
          source_type: string
        }
        Update: {
          attempts?: number
          created_at?: string
          error_message?: string | null
          error_state?: string | null
          id?: string
          last_attempt_at?: string
          resolved_at?: string | null
          source_id?: string
          source_type?: string
        }
        Relationships: []
      }
      rac_opportunities: {
        Row: {
          client_code: string | null
          client_key: string
          client_name: string
          client_status: string
          concluded_at: string | null
          created_at: string
          crm_opportunity_id: string | null
          equipment_id: string | null
          family: string | null
          filial_id: string | null
          generated_by: string
          id: string
          is_test: boolean
          loss_reason: string | null
          machine_key: string
          machine_model: string | null
          machine_serial: string | null
          need: string
          origin: string
          origin_client_code: string | null
          origin_client_name: string | null
          origin_filial_id: string | null
          responsible_user_id: string | null
          revisit_task_id: string | null
          revisited_at: string | null
          source_key: string
          source_pop_execution_id: string | null
          source_pops_machine_id: string | null
          source_product_id: string | null
          source_task_id: string | null
          stage: string
          technical_status: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_code?: string | null
          client_key: string
          client_name: string
          client_status?: string
          concluded_at?: string | null
          created_at?: string
          crm_opportunity_id?: string | null
          equipment_id?: string | null
          family?: string | null
          filial_id?: string | null
          generated_by?: string
          id?: string
          is_test?: boolean
          loss_reason?: string | null
          machine_key: string
          machine_model?: string | null
          machine_serial?: string | null
          need: string
          origin: string
          origin_client_code?: string | null
          origin_client_name?: string | null
          origin_filial_id?: string | null
          responsible_user_id?: string | null
          revisit_task_id?: string | null
          revisited_at?: string | null
          source_key: string
          source_pop_execution_id?: string | null
          source_pops_machine_id?: string | null
          source_product_id?: string | null
          source_task_id?: string | null
          stage?: string
          technical_status?: string | null
          updated_at?: string
        }
        Update: {
          client_code?: string | null
          client_key?: string
          client_name?: string
          client_status?: string
          concluded_at?: string | null
          created_at?: string
          crm_opportunity_id?: string | null
          equipment_id?: string | null
          family?: string | null
          filial_id?: string | null
          generated_by?: string
          id?: string
          is_test?: boolean
          loss_reason?: string | null
          machine_key?: string
          machine_model?: string | null
          machine_serial?: string | null
          need?: string
          origin?: string
          origin_client_code?: string | null
          origin_client_name?: string | null
          origin_filial_id?: string | null
          responsible_user_id?: string | null
          revisit_task_id?: string | null
          revisited_at?: string | null
          source_key?: string
          source_pop_execution_id?: string | null
          source_pops_machine_id?: string | null
          source_product_id?: string | null
          source_task_id?: string | null
          stage?: string
          technical_status?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rac_opportunities_crm_opportunity_id_fkey"
            columns: ["crm_opportunity_id"]
            isOneToOne: false
            referencedRelation: "opportunities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rac_opportunities_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rac_opportunities_origin_filial_id_fkey"
            columns: ["origin_filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rac_opportunities_revisit_task_id_fkey"
            columns: ["revisit_task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rac_opportunities_source_pop_execution_id_fkey"
            columns: ["source_pop_execution_id"]
            isOneToOne: false
            referencedRelation: "rac_pop_executions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rac_opportunities_source_pops_machine_id_fkey"
            columns: ["source_pops_machine_id"]
            isOneToOne: false
            referencedRelation: "pops_machines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rac_opportunities_source_task_id_fkey"
            columns: ["source_task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      rac_opportunity_events: {
        Row: {
          activity_date: string | null
          created_at: string
          created_by: string | null
          crm_opportunity_id: string | null
          event_type: string
          from_stage: string | null
          id: string
          note: string | null
          rac_opportunity_id: string
          task_id: string | null
          to_stage: string | null
          visit_schedule_id: string | null
        }
        ComputedFields: never
        Insert: {
          activity_date?: string | null
          created_at?: string
          created_by?: string | null
          crm_opportunity_id?: string | null
          event_type: string
          from_stage?: string | null
          id?: string
          note?: string | null
          rac_opportunity_id: string
          task_id?: string | null
          to_stage?: string | null
          visit_schedule_id?: string | null
        }
        Update: {
          activity_date?: string | null
          created_at?: string
          created_by?: string | null
          crm_opportunity_id?: string | null
          event_type?: string
          from_stage?: string | null
          id?: string
          note?: string | null
          rac_opportunity_id?: string
          task_id?: string | null
          to_stage?: string | null
          visit_schedule_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rac_opportunity_events_crm_opportunity_id_fkey"
            columns: ["crm_opportunity_id"]
            isOneToOne: false
            referencedRelation: "opportunities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rac_opportunity_events_rac_opportunity_id_fkey"
            columns: ["rac_opportunity_id"]
            isOneToOne: false
            referencedRelation: "rac_opportunities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rac_opportunity_events_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rac_opportunity_events_visit_schedule_id_fkey"
            columns: ["visit_schedule_id"]
            isOneToOne: false
            referencedRelation: "visit_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      rac_pop_executions: {
        Row: {
          created_at: string
          executed_at: string | null
          id: string
          os_number: string | null
          pops_machine_id: string
          seq: number
          service_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          executed_at?: string | null
          id?: string
          os_number?: string | null
          pops_machine_id: string
          seq: number
          service_id?: string | null
        }
        Update: {
          created_at?: string
          executed_at?: string | null
          id?: string
          os_number?: string | null
          pops_machine_id?: string
          seq?: number
          service_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rac_pop_executions_pops_machine_id_fkey"
            columns: ["pops_machine_id"]
            isOneToOne: false
            referencedRelation: "pops_machines"
            referencedColumns: ["id"]
          },
        ]
      }
      rac_settings: {
        Row: {
          activated_at: string
          historical_loaded_at: string | null
          id: boolean
          test_filial_id: string | null
          test_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          activated_at?: string
          historical_loaded_at?: string | null
          id?: boolean
          test_filial_id?: string | null
          test_user_id?: string | null
        }
        Update: {
          activated_at?: string
          historical_loaded_at?: string | null
          id?: boolean
          test_filial_id?: string | null
          test_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rac_settings_test_filial_id_fkey"
            columns: ["test_filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      rac_test_records: {
        Row: {
          created_at: string
          id: string
          record_id: string
          record_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          record_id: string
          record_type: string
        }
        Update: {
          created_at?: string
          id?: string
          record_id?: string
          record_type?: string
        }
        Relationships: []
      }
      reminders: {
        Row: {
          completed: boolean | null
          created_at: string
          date: string
          description: string | null
          id: string
          task_id: string
          time: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completed?: boolean | null
          created_at?: string
          date: string
          description?: string | null
          id?: string
          task_id: string
          time: string
          title: string
          updated_at?: string
        }
        Update: {
          completed?: boolean | null
          created_at?: string
          date?: string
          description?: string | null
          id?: string
          task_id?: string
          time?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_reminders_task"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      security_audit_log: {
        Row: {
          blocked: boolean | null
          created_at: string
          event_type: string
          id: string
          ip_address: unknown
          metadata: Json | null
          risk_score: number | null
          session_id: string | null
          target_user_id: string | null
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          blocked?: boolean | null
          created_at?: string
          event_type: string
          id?: string
          ip_address?: unknown
          metadata?: Json | null
          risk_score?: number | null
          session_id?: string | null
          target_user_id?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          blocked?: boolean | null
          created_at?: string
          event_type?: string
          id?: string
          ip_address?: unknown
          metadata?: Json | null
          risk_score?: number | null
          session_id?: string | null
          target_user_id?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      special_conditions: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          attachments: string[] | null
          client_code: string
          client_name: string
          condition_type: string | null
          created_at: string
          created_by: string
          discount_percent: number
          filial_id: string | null
          filial_name: string | null
          id: string
          installments: string | null
          invoice_number: string | null
          margin_percent: number | null
          nf_date: string | null
          observation: string | null
          payment_condition: string | null
          payment_condition_days: number | null
          payment_date: string | null
          payment_type: string | null
          sale_date: string | null
          sale_value: number
          seller_id: string
          seller_name: string | null
          status: string
          total_discount_value: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          attachments?: string[] | null
          client_code: string
          client_name: string
          condition_type?: string | null
          created_at?: string
          created_by?: string
          discount_percent?: number
          filial_id?: string | null
          filial_name?: string | null
          id?: string
          installments?: string | null
          invoice_number?: string | null
          margin_percent?: number | null
          nf_date?: string | null
          observation?: string | null
          payment_condition?: string | null
          payment_condition_days?: never
          payment_date?: string | null
          payment_type?: string | null
          sale_date?: string | null
          sale_value?: number
          seller_id?: string
          seller_name?: string | null
          status?: string
          total_discount_value?: never
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          attachments?: string[] | null
          client_code?: string
          client_name?: string
          condition_type?: string | null
          created_at?: string
          created_by?: string
          discount_percent?: number
          filial_id?: string | null
          filial_name?: string | null
          id?: string
          installments?: string | null
          invoice_number?: string | null
          margin_percent?: number | null
          nf_date?: string | null
          observation?: string | null
          payment_condition?: string | null
          payment_condition_days?: never
          payment_date?: string | null
          payment_type?: string | null
          sale_date?: string | null
          sale_value?: number
          seller_id?: string
          seller_name?: string | null
          status?: string
          total_discount_value?: never
          updated_at?: string
        }
        Relationships: []
      }
      task_access_metadata: {
        Row: {
          created_at: string | null
          created_by: string
          creator_approval_status: string | null
          creator_filial_id: string | null
          task_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by: string
          creator_approval_status?: string | null
          creator_filial_id?: string | null
          task_id: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          created_by?: string
          creator_approval_status?: string | null
          creator_filial_id?: string | null
          task_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "task_access_metadata_creator_filial_id_fkey"
            columns: ["creator_filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_access_metadata_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: true
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_commercial_responsibles: {
        Row: {
          ended_at: string | null
          id: string
          previous_user_id: string
          responsible_user_id: string
          sold_baseline: NonNullable<Json>
          started_at: string
          task_id: string
          transfer_id: string
        }
        ComputedFields: never
        Insert: {
          ended_at?: string | null
          id?: string
          previous_user_id: string
          responsible_user_id: string
          sold_baseline?: NonNullable<Json>
          started_at?: string
          task_id: string
          transfer_id: string
        }
        Update: {
          ended_at?: string | null
          id?: string
          previous_user_id?: string
          responsible_user_id?: string
          sold_baseline?: NonNullable<Json>
          started_at?: string
          task_id?: string
          transfer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_commercial_responsibles_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_commercial_responsibles_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "commercial_history_transfers"
            referencedColumns: ["id"]
          },
        ]
      }
      task_creation_log: {
        Row: {
          client: string | null
          created_at: string | null
          created_by: string | null
          id: string
          logged_at: string | null
          property: string | null
          responsible: string | null
          start_date: string | null
          task_id: string
        }
        ComputedFields: never
        Insert: {
          client?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: string
          logged_at?: string | null
          property?: string | null
          responsible?: string | null
          start_date?: string | null
          task_id: string
        }
        Update: {
          client?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: string
          logged_at?: string | null
          property?: string | null
          responsible?: string | null
          start_date?: string | null
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_task_creation_log_task"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_equipment: {
        Row: {
          created_at: string
          created_by: string
          equipment_id: string
          id: string
          task_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          equipment_id: string
          id?: string
          task_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          equipment_id?: string
          id?: string
          task_id?: string
        }
        Relationships: []
      }
      task_followups: {
        Row: {
          activity_date: string
          activity_type: Database["public"]["Enums"]["followup_activity_type"]
          client_code: string | null
          client_name: string
          client_temperature:
            | Database["public"]["Enums"]["client_temperature"]
            | null
          created_at: string
          created_by: string
          filial_id: string | null
          followup_status: Database["public"]["Enums"]["followup_status"]
          id: string
          next_return_date: string | null
          notes: string | null
          priority: Database["public"]["Enums"]["followup_priority"]
          responsible_user_id: string
          return_notes: string | null
          task_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activity_date?: string
          activity_type: Database["public"]["Enums"]["followup_activity_type"]
          client_code?: string | null
          client_name: string
          client_temperature?:
            | Database["public"]["Enums"]["client_temperature"]
            | null
          created_at?: string
          created_by?: string
          filial_id?: string | null
          followup_status?: Database["public"]["Enums"]["followup_status"]
          id?: string
          next_return_date?: string | null
          notes?: string | null
          priority?: Database["public"]["Enums"]["followup_priority"]
          responsible_user_id: string
          return_notes?: string | null
          task_id?: string | null
          updated_at?: string
        }
        Update: {
          activity_date?: string
          activity_type?: Database["public"]["Enums"]["followup_activity_type"]
          client_code?: string | null
          client_name?: string
          client_temperature?:
            | Database["public"]["Enums"]["client_temperature"]
            | null
          created_at?: string
          created_by?: string
          filial_id?: string | null
          followup_status?: Database["public"]["Enums"]["followup_status"]
          id?: string
          next_return_date?: string | null
          notes?: string | null
          priority?: Database["public"]["Enums"]["followup_priority"]
          responsible_user_id?: string
          return_notes?: string | null
          task_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_followups_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_followups_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_save_errors: {
        Row: {
          app_build: string | null
          created_at: string
          error_code: string | null
          error_message: string | null
          id: string
          occurred_at: string
          online: boolean | null
          stage: string
          submission_id: string | null
          task_id: string | null
          task_type: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          app_build?: string | null
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          occurred_at?: string
          online?: boolean | null
          stage: string
          submission_id?: string | null
          task_id?: string | null
          task_type?: string | null
          user_id: string
        }
        Update: {
          app_build?: string | null
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          occurred_at?: string
          online?: boolean | null
          stage?: string
          submission_id?: string | null
          task_id?: string | null
          task_type?: string | null
          user_id?: string
        }
        Relationships: []
      }
      tasks: {
        Row: {
          check_in_location: Json | null
          checklist_machine: Json | null
          client: string
          clientcode: string | null
          contact_function: string | null
          contact_name: string | null
          created_at: string
          created_by: string | null
          documents: string[] | null
          email: string | null
          end_date: string
          end_time: string
          equipment_list: Json | null
          equipment_quantity: number | null
          family_product: string | null
          filial: string | null
          filial_atendida: string | null
          final_km: number | null
          id: string
          initial_km: number | null
          is_prospect: boolean | null
          name: string
          next_action: string | null
          next_action_date: string | null
          observations: string | null
          opportunity_closing: string | null
          opportunity_impact: string | null
          opportunity_interest: string | null
          opportunity_urgency: string | null
          partial_sales_value: number | null
          phone: string | null
          photos: string[] | null
          priority: string
          property: string
          propertyhectares: number | null
          prospect_notes: string | null
          prospect_notes_justification: string | null
          responsible: string
          sales_confirmed: boolean | null
          sales_estimate: Json | null
          sales_type: string | null
          sales_value: number | null
          start_date: string
          start_time: string
          status: string
          submission_id: string | null
          task_type: string
          technical_category: string | null
          technical_funnel_stage: string | null
          technical_visit_data: Json | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          check_in_location?: Json | null
          checklist_machine?: Json | null
          client: string
          clientcode?: string | null
          contact_function?: string | null
          contact_name?: string | null
          created_at?: string
          created_by?: string | null
          documents?: string[] | null
          email?: string | null
          end_date: string
          end_time: string
          equipment_list?: Json | null
          equipment_quantity?: number | null
          family_product?: string | null
          filial?: string | null
          filial_atendida?: string | null
          final_km?: number | null
          id?: string
          initial_km?: number | null
          is_prospect?: boolean | null
          name: string
          next_action?: string | null
          next_action_date?: string | null
          observations?: string | null
          opportunity_closing?: string | null
          opportunity_impact?: string | null
          opportunity_interest?: string | null
          opportunity_urgency?: string | null
          partial_sales_value?: number | null
          phone?: string | null
          photos?: string[] | null
          priority: string
          property: string
          propertyhectares?: number | null
          prospect_notes?: string | null
          prospect_notes_justification?: string | null
          responsible: string
          sales_confirmed?: boolean | null
          sales_estimate?: Json | null
          sales_type?: string | null
          sales_value?: number | null
          start_date: string
          start_time: string
          status?: string
          submission_id?: string | null
          task_type?: string
          technical_category?: string | null
          technical_funnel_stage?: string | null
          technical_visit_data?: Json | null
          updated_at?: string
        }
        Update: {
          check_in_location?: Json | null
          checklist_machine?: Json | null
          client?: string
          clientcode?: string | null
          contact_function?: string | null
          contact_name?: string | null
          created_at?: string
          created_by?: string | null
          documents?: string[] | null
          email?: string | null
          end_date?: string
          end_time?: string
          equipment_list?: Json | null
          equipment_quantity?: number | null
          family_product?: string | null
          filial?: string | null
          filial_atendida?: string | null
          final_km?: number | null
          id?: string
          initial_km?: number | null
          is_prospect?: boolean | null
          name?: string
          next_action?: string | null
          next_action_date?: string | null
          observations?: string | null
          opportunity_closing?: string | null
          opportunity_impact?: string | null
          opportunity_interest?: string | null
          opportunity_urgency?: string | null
          partial_sales_value?: number | null
          phone?: string | null
          photos?: string[] | null
          priority?: string
          property?: string
          propertyhectares?: number | null
          prospect_notes?: string | null
          prospect_notes_justification?: string | null
          responsible?: string
          sales_confirmed?: boolean | null
          sales_estimate?: Json | null
          sales_type?: string | null
          sales_value?: number | null
          start_date?: string
          start_time?: string
          status?: string
          submission_id?: string | null
          task_type?: string
          technical_category?: string | null
          technical_funnel_stage?: string | null
          technical_visit_data?: Json | null
          updated_at?: string
        }
        Relationships: []
      }
      tasks_backup: {
        Row: {
          check_in_location: Json | null
          client: string | null
          clientcode: string | null
          created_at: string | null
          created_by: string | null
          documents: string[] | null
          email: string | null
          end_date: string | null
          end_time: string | null
          equipment_list: Json | null
          equipment_quantity: number | null
          family_product: string | null
          filial: string | null
          final_km: number | null
          id: string | null
          initial_km: number | null
          is_prospect: boolean | null
          name: string | null
          observations: string | null
          partial_sales_value: number | null
          phone: string | null
          photos: string[] | null
          priority: string | null
          property: string | null
          propertyhectares: number | null
          prospect_notes: string | null
          prospect_notes_justification: string | null
          responsible: string | null
          sales_confirmed: boolean | null
          sales_type: string | null
          sales_value: number | null
          start_date: string | null
          start_time: string | null
          status: string | null
          task_type: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          check_in_location?: Json | null
          client?: string | null
          clientcode?: string | null
          created_at?: string | null
          created_by?: string | null
          documents?: string[] | null
          email?: string | null
          end_date?: string | null
          end_time?: string | null
          equipment_list?: Json | null
          equipment_quantity?: number | null
          family_product?: string | null
          filial?: string | null
          final_km?: number | null
          id?: string | null
          initial_km?: number | null
          is_prospect?: boolean | null
          name?: string | null
          observations?: string | null
          partial_sales_value?: number | null
          phone?: string | null
          photos?: string[] | null
          priority?: string | null
          property?: string | null
          propertyhectares?: number | null
          prospect_notes?: string | null
          prospect_notes_justification?: string | null
          responsible?: string | null
          sales_confirmed?: boolean | null
          sales_type?: string | null
          sales_value?: number | null
          start_date?: string | null
          start_time?: string | null
          status?: string | null
          task_type?: string | null
          updated_at?: string | null
        }
        Update: {
          check_in_location?: Json | null
          client?: string | null
          clientcode?: string | null
          created_at?: string | null
          created_by?: string | null
          documents?: string[] | null
          email?: string | null
          end_date?: string | null
          end_time?: string | null
          equipment_list?: Json | null
          equipment_quantity?: number | null
          family_product?: string | null
          filial?: string | null
          final_km?: number | null
          id?: string | null
          initial_km?: number | null
          is_prospect?: boolean | null
          name?: string | null
          observations?: string | null
          partial_sales_value?: number | null
          phone?: string | null
          photos?: string[] | null
          priority?: string | null
          property?: string | null
          propertyhectares?: number | null
          prospect_notes?: string | null
          prospect_notes_justification?: string | null
          responsible?: string | null
          sales_confirmed?: boolean | null
          sales_type?: string | null
          sales_value?: number | null
          start_date?: string | null
          start_time?: string | null
          status?: string | null
          task_type?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      tasks_backup_oct2025: {
        Row: {
          check_in_location: Json | null
          client: string | null
          clientcode: string | null
          created_at: string | null
          created_by: string | null
          documents: string[] | null
          email: string | null
          end_date: string | null
          end_time: string | null
          equipment_list: Json | null
          equipment_quantity: number | null
          family_product: string | null
          filial: string | null
          filial_atendida: string | null
          final_km: number | null
          id: string | null
          initial_km: number | null
          is_prospect: boolean | null
          name: string | null
          observations: string | null
          partial_sales_value: number | null
          phone: string | null
          photos: string[] | null
          priority: string | null
          property: string | null
          propertyhectares: number | null
          prospect_notes: string | null
          prospect_notes_justification: string | null
          responsible: string | null
          sales_confirmed: boolean | null
          sales_type: string | null
          sales_value: number | null
          start_date: string | null
          start_time: string | null
          status: string | null
          task_type: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          check_in_location?: Json | null
          client?: string | null
          clientcode?: string | null
          created_at?: string | null
          created_by?: string | null
          documents?: string[] | null
          email?: string | null
          end_date?: string | null
          end_time?: string | null
          equipment_list?: Json | null
          equipment_quantity?: number | null
          family_product?: string | null
          filial?: string | null
          filial_atendida?: string | null
          final_km?: number | null
          id?: string | null
          initial_km?: number | null
          is_prospect?: boolean | null
          name?: string | null
          observations?: string | null
          partial_sales_value?: number | null
          phone?: string | null
          photos?: string[] | null
          priority?: string | null
          property?: string | null
          propertyhectares?: number | null
          prospect_notes?: string | null
          prospect_notes_justification?: string | null
          responsible?: string | null
          sales_confirmed?: boolean | null
          sales_type?: string | null
          sales_value?: number | null
          start_date?: string | null
          start_time?: string | null
          status?: string | null
          task_type?: string | null
          updated_at?: string | null
        }
        Update: {
          check_in_location?: Json | null
          client?: string | null
          clientcode?: string | null
          created_at?: string | null
          created_by?: string | null
          documents?: string[] | null
          email?: string | null
          end_date?: string | null
          end_time?: string | null
          equipment_list?: Json | null
          equipment_quantity?: number | null
          family_product?: string | null
          filial?: string | null
          filial_atendida?: string | null
          final_km?: number | null
          id?: string | null
          initial_km?: number | null
          is_prospect?: boolean | null
          name?: string | null
          observations?: string | null
          partial_sales_value?: number | null
          phone?: string | null
          photos?: string[] | null
          priority?: string | null
          property?: string | null
          propertyhectares?: number | null
          prospect_notes?: string | null
          prospect_notes_justification?: string | null
          responsible?: string | null
          sales_confirmed?: boolean | null
          sales_type?: string | null
          sales_value?: number | null
          start_date?: string | null
          start_time?: string | null
          status?: string | null
          task_type?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      team_vacations: {
        Row: {
          created_at: string
          created_by: string
          employee_name: string
          employee_role: string | null
          employee_user_id: string | null
          end_date: string
          filial_id: string
          id: string
          is_cancelled: boolean
          observation: string | null
          start_date: string
          total_days: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          employee_name: string
          employee_role?: string | null
          employee_user_id?: string | null
          end_date: string
          filial_id: string
          id?: string
          is_cancelled?: boolean
          observation?: string | null
          start_date: string
          total_days?: never
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          employee_name?: string
          employee_role?: string | null
          employee_user_id?: string | null
          end_date?: string
          filial_id?: string
          id?: string
          is_cancelled?: boolean
          observation?: string | null
          start_date?: string
          total_days?: never
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_vacations_employee_user_id_fkey"
            columns: ["employee_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "team_vacations_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      training_assignments: {
        Row: {
          created_at: string
          cycle_id: string
          filial_id: string | null
          id: string
          operational_function: string | null
          training_catalog_id: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          cycle_id: string
          filial_id?: string | null
          id?: string
          operational_function?: string | null
          training_catalog_id: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          cycle_id?: string
          filial_id?: string | null
          id?: string
          operational_function?: string | null
          training_catalog_id?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "training_assignments_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "training_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_assignments_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_assignments_training_catalog_id_fkey"
            columns: ["training_catalog_id"]
            isOneToOne: false
            referencedRelation: "training_catalog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_assignments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      training_catalog: {
        Row: {
          active: boolean
          archived_at: string | null
          counts_for_goal: boolean
          created_at: string
          cycle_id: string | null
          default_hours: number
          id: string
          mandatory: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          archived_at?: string | null
          counts_for_goal?: boolean
          created_at?: string
          cycle_id?: string | null
          default_hours: number
          id?: string
          mandatory?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          archived_at?: string | null
          counts_for_goal?: boolean
          created_at?: string
          cycle_id?: string | null
          default_hours?: number
          id?: string
          mandatory?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_catalog_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "training_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      training_catalog_legacy_backup_20261208: {
        Row: {
          active: boolean | null
          counts_for_goal: boolean | null
          created_at: string | null
          default_hours: number | null
          id: string | null
          name: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean | null
          counts_for_goal?: boolean | null
          created_at?: string | null
          default_hours?: number | null
          id?: string | null
          name?: string | null
          updated_at?: string | null
        }
        Update: {
          active?: boolean | null
          counts_for_goal?: boolean | null
          created_at?: string | null
          default_hours?: number | null
          id?: string | null
          name?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      training_cycle_frozen_goals: {
        Row: {
          cycle_id: string
          frozen_at: string
          hours: number
          name: string
          training_catalog_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cycle_id: string
          frozen_at?: string
          hours: number
          name: string
          training_catalog_id: string
          user_id: string
        }
        Update: {
          cycle_id?: string
          frozen_at?: string
          hours?: number
          name?: string
          training_catalog_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_cycle_frozen_goals_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "training_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_cycle_frozen_goals_training_catalog_id_fkey"
            columns: ["training_catalog_id"]
            isOneToOne: false
            referencedRelation: "training_catalog"
            referencedColumns: ["id"]
          },
        ]
      }
      training_cycles: {
        Row: {
          active: boolean
          created_at: string
          end_date: string
          frozen_at: string | null
          id: string
          name: string
          start_date: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          end_date: string
          frozen_at?: string | null
          id?: string
          name: string
          start_date: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          end_date?: string
          frozen_at?: string | null
          id?: string
          name?: string
          start_date?: string
          updated_at?: string
        }
        Relationships: []
      }
      training_goal_settings: {
        Row: {
          created_at: string
          goal_deadline: string
          id: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          goal_deadline: string
          id?: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          goal_deadline?: string
          id?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      training_import_batches: {
        Row: {
          assignments_count: number
          created_at: string
          created_by: string
          cycle_id: string
          file_name: string
          id: string
          imported_rows: number
        }
        ComputedFields: never
        Insert: {
          assignments_count?: number
          created_at?: string
          created_by: string
          cycle_id: string
          file_name: string
          id?: string
          imported_rows?: number
        }
        Update: {
          assignments_count?: number
          created_at?: string
          created_by?: string
          cycle_id?: string
          file_name?: string
          id?: string
          imported_rows?: number
        }
        Relationships: [
          {
            foreignKeyName: "training_import_batches_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "training_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      trainings: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string
          filial_id: string | null
          hours: number
          id: string
          name: string
          status: string
          training_catalog_id: string | null
          training_date: string
          training_time: string
          updated_at: string
          user_id: string
          user_name: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by: string
          filial_id?: string | null
          hours: number
          id?: string
          name: string
          status?: string
          training_catalog_id?: string | null
          training_date: string
          training_time: string
          updated_at?: string
          user_id: string
          user_name: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string
          filial_id?: string | null
          hours?: number
          id?: string
          name?: string
          status?: string
          training_catalog_id?: string | null
          training_date?: string
          training_time?: string
          updated_at?: string
          user_id?: string
          user_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "trainings_training_catalog_id_fkey"
            columns: ["training_catalog_id"]
            isOneToOne: false
            referencedRelation: "training_catalog"
            referencedColumns: ["id"]
          },
        ]
      }
      trainings_legacy_backup_20261208: {
        Row: {
          created_at: string | null
          created_by: string | null
          filial_id: string | null
          hours: number | null
          id: string | null
          name: string | null
          status: string | null
          training_catalog_id: string | null
          training_date: string | null
          training_time: string | null
          updated_at: string | null
          user_id: string | null
          user_name: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          filial_id?: string | null
          hours?: number | null
          id?: string | null
          name?: string | null
          status?: string | null
          training_catalog_id?: string | null
          training_date?: string | null
          training_time?: string | null
          updated_at?: string | null
          user_id?: string | null
          user_name?: string | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          filial_id?: string | null
          hours?: number | null
          id?: string | null
          name?: string | null
          status?: string | null
          training_catalog_id?: string | null
          training_date?: string | null
          training_time?: string | null
          updated_at?: string | null
          user_id?: string | null
          user_name?: string | null
        }
        Relationships: []
      }
      user_account_links: {
        Row: {
          alias_user_id: string
          created_at: string
          created_by: string | null
          pm_registration: string | null
          primary_user_id: string
          reason: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alias_user_id: string
          created_at?: string
          created_by?: string | null
          pm_registration?: string | null
          primary_user_id: string
          reason?: string | null
          updated_at?: string
        }
        Update: {
          alias_user_id?: string
          created_at?: string
          created_by?: string | null
          pm_registration?: string | null
          primary_user_id?: string
          reason?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      user_app_versions: {
        Row: {
          app_version: string | null
          build_hash: string
          build_time: string | null
          created_at: string
          device_id: string
          id: string
          last_seen_at: string
          platform: string | null
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          app_version?: string | null
          build_hash: string
          build_time?: string | null
          created_at?: string
          device_id: string
          id?: string
          last_seen_at?: string
          platform?: string | null
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          app_version?: string | null
          build_hash?: string
          build_time?: string | null
          created_at?: string
          device_id?: string
          id?: string
          last_seen_at?: string
          platform?: string | null
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_directory_cache: {
        Row: {
          approval_status: string
          email: string | null
          filial_id: string | null
          filial_nome: string | null
          id: string
          last_updated: string | null
          name: string
          profile_id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          approval_status: string
          email?: string | null
          filial_id?: string | null
          filial_nome?: string | null
          id?: string
          last_updated?: string | null
          name: string
          profile_id: string
          role: string
          user_id: string
        }
        Update: {
          approval_status?: string
          email?: string | null
          filial_id?: string | null
          filial_nome?: string | null
          id?: string
          last_updated?: string | null
          name?: string
          profile_id?: string
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      user_filiais: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          deactivated_at: string | null
          deactivated_by: string | null
          filial_id: string
          id: string
          notes: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          deactivated_at?: string | null
          deactivated_by?: string | null
          filial_id: string
          id?: string
          notes?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          deactivated_at?: string | null
          deactivated_by?: string | null
          filial_id?: string
          id?: string
          notes?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_filiais_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
      user_invitations: {
        Row: {
          created_at: string
          created_by: string
          email: string
          expires_at: string
          id: string
          status: string
          token: string
          used_at: string | null
          used_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          email: string
          expires_at?: string
          id?: string
          status?: string
          token: string
          used_at?: string | null
          used_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          email?: string
          expires_at?: string
          id?: string
          status?: string
          token?: string
          used_at?: string | null
          used_by?: string | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      visit_schedules: {
        Row: {
          client_code: string
          client_email: string | null
          client_name: string
          client_phone: string | null
          client_property: string | null
          created_at: string
          created_by: string
          filial: string
          filial_id: string | null
          id: string
          observation: string | null
          planned_date: string
          realized_at: string | null
          realized_task_id: string | null
          reschedule_from_id: string | null
          seller_id: string
          seller_name: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_code: string
          client_email?: string | null
          client_name: string
          client_phone?: string | null
          client_property?: string | null
          created_at?: string
          created_by: string
          filial: string
          filial_id?: string | null
          id?: string
          observation?: string | null
          planned_date: string
          realized_at?: string | null
          realized_task_id?: string | null
          reschedule_from_id?: string | null
          seller_id: string
          seller_name: string
          status?: string
          updated_at?: string
        }
        Update: {
          client_code?: string
          client_email?: string | null
          client_name?: string
          client_phone?: string | null
          client_property?: string | null
          created_at?: string
          created_by?: string
          filial?: string
          filial_id?: string | null
          id?: string
          observation?: string | null
          planned_date?: string
          realized_at?: string | null
          realized_task_id?: string | null
          reschedule_from_id?: string | null
          seller_id?: string
          seller_name?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "visit_schedules_reschedule_from_id_fkey"
            columns: ["reschedule_from_id"]
            isOneToOne: false
            referencedRelation: "visit_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      team_vacations_view: {
        Row: {
          created_at: string | null
          created_by: string | null
          employee_name: string | null
          employee_role: string | null
          employee_user_id: string | null
          end_date: string | null
          filial_id: string | null
          filial_name: string | null
          id: string | null
          is_cancelled: boolean | null
          observation: string | null
          start_date: string | null
          status: string | null
          total_days: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "team_vacations_employee_user_id_fkey"
            columns: ["employee_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "team_vacations_filial_id_fkey"
            columns: ["filial_id"]
            isOneToOne: false
            referencedRelation: "filiais"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      begin_my_client_summary: {
        Args: {
          p_end: string
          p_filial_ids: string[]
          p_key: string
          p_retry: boolean
          p_seller: string
          p_start: string
          p_user: string
        }
        Returns: Json
      }
      calculate_task_partial_sales_value: {
        Args: { task_id: string }
        Returns: number
      }
      can_access_customer_data: {
        Args: { task_owner_id: string }
        Returns: boolean
      }
      can_access_media_object: { Args: { p_name: string }; Returns: boolean }
      can_access_task_related_data: {
        Args: { p_task_id: string }
        Returns: boolean
      }
      can_edit_client_equipment: {
        Args: { p_equipment_id: string }
        Returns: boolean
      }
      can_insert_vacation: { Args: { p_filial_id: string }; Returns: boolean }
      can_manage_equipment_regularization: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      can_modify_user_role: {
        Args: { new_role: string; target_user_id: string }
        Returns: boolean
      }
      can_operate_equipment_regularization: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      can_perform_admin_action: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      can_view_equipment_park: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      can_view_opportunity: {
        Args: { p_opportunity_id: string }
        Returns: boolean
      }
      check_advanced_rate_limit: {
        Args: {
          max_attempts?: number
          operation_type?: string
          time_window?: string
        }
        Returns: boolean
      }
      check_bi_security_alerts: {
        Args: Record<PropertyKey, never>
        Returns: {
          alert_type: string
          count: number
          description: string
          recommendation: string
          severity: string
        }[]
      }
      check_client_data_access_patterns: {
        Args: Record<PropertyKey, never>
        Returns: {
          access_count: number
          alert_type: string
          description: string
          recommendation: string
          severity: string
          user_count: number
        }[]
      }
      check_client_operation_rate_limit: {
        Args: { operation_type?: string }
        Returns: boolean
      }
      check_customer_data_access_alerts: {
        Args: Record<PropertyKey, never>
        Returns: {
          alert_type: string
          count: number
          description: string
          recommendation: string
          severity: string
        }[]
      }
      check_data_access_rate_limit: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      check_data_integrity: {
        Args: Record<PropertyKey, never>
        Returns: {
          issue_count: number
          issue_type: string
          severity: string
          table_name: string
        }[]
      }
      check_function_security_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          function_name: string
          has_search_path: boolean
          is_secure: boolean
          recommendation: string
        }[]
      }
      check_login_rate_limit: { Args: { user_email: string }; Returns: boolean }
      check_security_threats: {
        Args: Record<PropertyKey, never>
        Returns: {
          event_count: number
          recommendation: string
          threat_level: string
          threat_type: string
        }[]
      }
      check_sensitive_data_rate_limit: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      check_suspicious_login_pattern: {
        Args: { ip_address?: unknown; user_email: string }
        Returns: boolean
      }
      clean_duplicate_tasks: {
        Args: Record<PropertyKey, never>
        Returns: {
          action: string
          client: string
          created_at: string
          responsible: string
          task_id: string
        }[]
      }
      cleanup_old_security_logs: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      cleanup_orphaned_data: {
        Args: Record<PropertyKey, never>
        Returns: {
          action: string
          count: number
          table_name: string
        }[]
      }
      client_filter_match: {
        Args: {
          p_client_code: string
          p_client_name: string
          v_code: string
          v_name: string
        }
        Returns: boolean
      }
      compute_followup_from_task:
        | {
            Args: {
              p_base_date: string
              p_sales_type: string
              p_status: string
              p_task_type: string
            }
            Returns: {
              followup_status: Database["public"]["Enums"]["followup_status"]
              next_return_date: string
            }[]
          }
        | {
            Args: {
              p_base_date: string
              p_sales_type: string
              p_status: string
              p_task_type: string
            }
            Returns: {
              followup_status: Database["public"]["Enums"]["followup_status"]
              next_return_date: string
            }[]
          }
      correct_history_sale: {
        Args: { p_credit_id: string; p_items: Json; p_new_amount: number }
        Returns: boolean
      }
      create_client_equipment: {
        Args: {
          p_client_code?: string
          p_client_name: string
          p_filial_id?: string
          p_hours?: number
          p_machine_status?: string
          p_machine_type?: string
          p_model?: string
          p_observation?: string
          p_serial_chassis?: string
          p_year?: number
        }
        Returns: {
          client_code: string | null
          client_name: string
          created_at: string
          created_by: string | null
          filial_id: string | null
          hours: number | null
          id: string
          import_batch_id: string | null
          last_validation_at: string | null
          machine_status: string
          machine_type: string | null
          model: string | null
          observation: string | null
          previous_client_code: string | null
          previous_client_name: string | null
          product_raw: string | null
          puk_status: string | null
          serial_chassis: string | null
          transfer_history: Json | null
          transfer_observation: string | null
          transferred_at: string | null
          transferred_by: string | null
          updated_at: string
          validated_by: string | null
          validation_filial_at: string | null
          validation_filial_id: string | null
          validation_filial_pending: boolean
          validation_filial_source: string | null
          validation_priority: boolean
          validation_priority_reason: string | null
          validation_priority_updated_at: string | null
          validation_source: string | null
          year: number | null
        }[]
        SetofOptions: {
          from: "*"
          to: "client_equipment"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      create_secure_profile: {
        Args: {
          email_param: string
          filial_id_param?: string
          name_param: string
          role_param?: string
          user_id_param: string
        }
        Returns: string
      }
      debug_user_security_info: {
        Args: Record<PropertyKey, never>
        Returns: {
          current_user_id: string
          filial_id: string
          filial_name: string
          has_supervisor_role: boolean
          profile_approved: boolean
          profile_role: string
          security_level: string
        }[]
      }
      delete_announcement: { Args: { p_id: string }; Returns: boolean }
      detect_customer_data_theft_attempts: {
        Args: Record<PropertyKey, never>
        Returns: {
          alert_level: string
          event_count: number
          recommended_action: string
          threat_description: string
        }[]
      }
      effective_filial_ids: {
        Args: { p_filial_id?: string }
        Returns: string[]
      }
      ensure_campaign_client_master: {
        Args: { p_client_code: string; p_client_name: string }
        Returns: {
          client_code: string
          client_name: string
          created_at: string
          created_by: string | null
          id: string
          source: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "campaign_clients_master"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      equipment_park_scope: {
        Args: {
          p_filial_id: string
          p_filial_ids: string[]
          p_include_sem_filial: boolean
        }
        Returns: {
          all_filiais: boolean
          ids: string[]
          include_null: boolean
        }[]
      }
      equipment_regularization_assert_batch_filial: {
        Args: { p_batch_id: string; p_filial_id?: string }
        Returns: undefined
      }
      equipment_regularization_batch_status: {
        Args: { p_batch_id: string }
        Returns: string
      }
      equipment_regularization_cancel: {
        Args: { p_batch_id: string; p_filial_id?: string; p_reason?: string }
        Returns: {
          applied_at: string | null
          applied_by: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          created_at: string
          created_by: string | null
          document_date: string
          email_message: string | null
          email_subject: string | null
          generated_at: string
          header_city: string
          header_state: string
          history: NonNullable<Json>
          id: string
          notes: string | null
          pdf_generated_at: string | null
          pdf_generated_by: string | null
          pmp_number: string | null
          provider_message_id: string | null
          recipient_email: string | null
          recipient_name: string | null
          recipients: string[] | null
          send_attempts: number
          send_error: string | null
          send_status: string
          sent_at: string | null
          sent_by: string | null
          signer_name: string
          signer_role: string
          status: string
          updated_at: string
          validation_started_at: string | null
          validation_started_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "equipment_regularization_batches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      equipment_regularization_conclude: {
        Args: { p_batch_id: string; p_filial_id?: string; p_notes?: string }
        Returns: Json
      }
      equipment_regularization_confirm_send: {
        Args: { p_batch_id: string; p_filial_id?: string }
        Returns: {
          applied_at: string | null
          applied_by: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          created_at: string
          created_by: string | null
          document_date: string
          email_message: string | null
          email_subject: string | null
          generated_at: string
          header_city: string
          header_state: string
          history: NonNullable<Json>
          id: string
          notes: string | null
          pdf_generated_at: string | null
          pdf_generated_by: string | null
          pmp_number: string | null
          provider_message_id: string | null
          recipient_email: string | null
          recipient_name: string | null
          recipients: string[] | null
          send_attempts: number
          send_error: string | null
          send_status: string
          sent_at: string | null
          sent_by: string | null
          signer_name: string
          signer_role: string
          status: string
          updated_at: string
          validation_started_at: string | null
          validation_started_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "equipment_regularization_batches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      equipment_regularization_create_batch: {
        Args: {
          p_document_date?: string
          p_equipment_ids: string[]
          p_filial_id?: string
          p_filial_ids?: string[]
          p_header_city?: string
          p_header_state?: string
          p_include_sem_filial?: boolean
          p_notes?: string
          p_pmp_number?: string
          p_recipient_email?: string
          p_recipient_name?: string
          p_signer_name?: string
          p_signer_role?: string
        }
        Returns: Json
      }
      equipment_regularization_finalize: {
        Args: {
          p_batch_id: string
          p_email_message?: string
          p_email_subject?: string
          p_filial_id?: string
          p_provider_message_id?: string
          p_recipients: string[]
        }
        Returns: Json
      }
      equipment_regularization_get_batch: {
        Args: { p_batch_id: string; p_filial_id?: string }
        Returns: Json
      }
      equipment_regularization_history_entry: {
        Args: { p_details?: Json; p_event: string }
        Returns: Json
      }
      equipment_regularization_is_locked: {
        Args: { p_equipment_id: string }
        Returns: boolean
      }
      equipment_regularization_is_regularized: {
        Args: { p_equipment_id: string }
        Returns: boolean
      }
      equipment_regularization_list_batches: {
        Args: {
          p_client?: string
          p_filial_id?: string
          p_filial_ids?: string[]
          p_include_sem_filial?: boolean
          p_page?: number
          p_page_size?: number
          p_stage: string
        }
        Returns: Json
      }
      equipment_regularization_lock_batch: {
        Args: { p_action: string; p_batch_id: string; p_filial_id: string }
        Returns: {
          applied_at: string | null
          applied_by: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          created_at: string
          created_by: string | null
          document_date: string
          email_message: string | null
          email_subject: string | null
          generated_at: string
          header_city: string
          header_state: string
          history: NonNullable<Json>
          id: string
          notes: string | null
          pdf_generated_at: string | null
          pdf_generated_by: string | null
          pmp_number: string | null
          provider_message_id: string | null
          recipient_email: string | null
          recipient_name: string | null
          recipients: string[] | null
          send_attempts: number
          send_error: string | null
          send_status: string
          sent_at: string | null
          sent_by: string | null
          signer_name: string
          signer_role: string
          status: string
          updated_at: string
          validation_started_at: string | null
          validation_started_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "equipment_regularization_batches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      equipment_regularization_mark_pdf_generated: {
        Args: { p_batch_id: string; p_filial_id?: string }
        Returns: undefined
      }
      equipment_regularization_mark_send_error: {
        Args: {
          p_batch_id: string
          p_error: string
          p_filial_id?: string
          p_recipients?: string[]
        }
        Returns: undefined
      }
      equipment_regularization_open_statuses: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      equipment_regularization_pending_clients: {
        Args: {
          p_chassis?: string
          p_client?: string
          p_filial_id?: string
          p_filial_ids?: string[]
          p_include_sem_filial?: boolean
          p_page?: number
          p_page_size?: number
          p_situation?: string
          p_without_filial?: boolean
        }
        Returns: Json
      }
      equipment_regularization_pending_kpis: {
        Args: {
          p_chassis?: string
          p_client?: string
          p_filial_id?: string
          p_filial_ids?: string[]
          p_include_sem_filial?: boolean
          p_situation?: string
          p_without_filial?: boolean
        }
        Returns: Json
      }
      equipment_regularization_pending_machines: {
        Args: {
          p_chassis?: string
          p_client?: string
          p_client_key: string
          p_filial_id?: string
          p_filial_ids?: string[]
          p_include_sem_filial?: boolean
          p_situation?: string
          p_without_filial?: boolean
        }
        Returns: Json
      }
      equipment_regularization_register_send: {
        Args: {
          p_batch_id: string
          p_email_message?: string
          p_email_subject?: string
          p_filial_id?: string
          p_recipients: string[]
        }
        Returns: Json
      }
      equipment_regularization_remove_item: {
        Args: { p_filial_id?: string; p_item_id: string; p_reason: string }
        Returns: Json
      }
      equipment_regularization_situation_norm: {
        Args: { p_situation: string }
        Returns: string
      }
      equipment_regularization_start_validation: {
        Args: { p_batch_id: string; p_filial_id?: string; p_notes?: string }
        Returns: Json
      }
      execute_history_transfer: {
        Args: {
          p_filial_id?: string
          p_from?: string
          p_include_rac?: boolean
          p_origin: string
          p_role?: string
          p_target: string
          p_to?: string
        }
        Returns: string
      }
      finish_my_client_summary: {
        Args: {
          p_attempt: number
          p_error: string
          p_gateway_ids: Json
          p_id: string
          p_outcome: string
          p_result: Json
          p_user: string
        }
        Returns: undefined
      }
      get_activity_metrics_v2: {
        Args: {
          p_client_code?: string
          p_client_name?: string
          p_end_date?: string
          p_filial_id?: string
          p_responsible_user_id?: string
          p_start_date?: string
        }
        Returns: Json
      }
      get_announcement_divisionais: {
        Args: Record<PropertyKey, never>
        Returns: {
          divisional: string
        }[]
      }
      get_clients_overview_v2: {
        Args: {
          p_end_date?: string
          p_filial_id?: string
          p_limit?: number
          p_offset?: number
          p_responsible_user_id?: string
          p_search?: string
          p_start_date?: string
        }
        Returns: Json
      }
      get_commercial_transfer_view: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_completely_secure_tasks: {
        Args: Record<PropertyKey, never>
        Returns: {
          access_level: string
          check_in_location: Json
          client: string
          clientcode: string
          created_at: string
          created_by: string
          documents: string[]
          email: string
          end_date: string
          end_time: string
          equipment_list: Json
          equipment_quantity: number
          family_product: string
          filial: string
          final_km: number
          id: string
          initial_km: number
          is_customer_data_protected: boolean
          is_prospect: boolean
          name: string
          observations: string
          partial_sales_value: number
          phone: string
          photos: string[]
          priority: string
          property: string
          propertyhectares: number
          prospect_notes: string
          responsible: string
          sales_confirmed: boolean
          sales_type: string
          sales_value: number
          start_date: string
          start_time: string
          status: string
          task_type: string
          updated_at: string
        }[]
      }
      get_consolidated_sales_counts: {
        Args: {
          p_created_by?: string
          p_end_date?: string
          p_filial?: string
          p_filial_atendida?: string
          p_start_date?: string
          p_task_types?: string[]
        }
        Returns: {
          checklists_count: number
          ligacoes_count: number
          prospects_count: number
          prospects_value: number
          vendas_ganhas_count: number
          vendas_ganhas_value: number
          vendas_parciais_count: number
          vendas_parciais_value: number
          vendas_perdidas_count: number
          vendas_perdidas_value: number
          visitas_count: number
        }[]
      }
      get_consolidated_sales_counts_v2: {
        Args: {
          p_end_date?: string
          p_filial_id?: string
          p_responsible_user_id?: string
          p_start_date?: string
        }
        Returns: Json
      }
      get_equipment_park_export: {
        Args: {
          p_after_id?: string
          p_client_code?: string
          p_client_name?: string
          p_filial_id?: string
          p_filial_ids?: string[]
          p_include_sem_filial?: boolean
          p_limit?: number
          p_machine_status?: string
          p_machine_type?: string
          p_puk_status?: string
          p_search?: string
          p_validated_by?: string[]
          p_validation_priority?: boolean
        }
        Returns: {
          client_code: string
          client_name: string
          filial_id: string
          filial_nome: string
          hours: number
          id: string
          last_validation_at: string
          machine_status: string
          machine_type: string
          model: string
          serial_chassis: string
          updated_at: string
          validated_by: string
          validation_priority: boolean
          year: number
        }[]
      }
      get_equipment_park_kpis: {
        Args: {
          p_filial_id?: string
          p_filial_ids?: string[]
          p_include_sem_filial?: boolean
          p_machine_status?: string
          p_puk_status?: string
          p_search?: string
          p_validation_priority?: boolean
        }
        Returns: {
          clientes: number
          nao_prioridades: number
          pendentes: number
          prioridades: number
          total: number
          total_validadas: number
          validacoes_7d: number
        }[]
      }
      get_equipment_park_paginated: {
        Args: {
          p_client_code?: string
          p_client_name?: string
          p_filial_id?: string
          p_filial_ids?: string[]
          p_include_sem_filial?: boolean
          p_limit?: number
          p_machine_status?: string
          p_machine_type?: string
          p_offset?: number
          p_puk_status?: string
          p_search?: string
          p_validated_by?: string[]
          p_validation_priority?: boolean
        }
        Returns: {
          client_code: string
          client_name: string
          created_at: string
          filial_id: string
          filial_nome: string
          hours: number
          id: string
          last_validation_at: string
          machine_status: string
          machine_type: string
          model: string
          observation: string
          previous_client_code: string
          previous_client_name: string
          product_raw: string
          puk_status: string
          serial_chassis: string
          total_count: number
          transfer_observation: string
          transferred_at: string
          transferred_by: string
          updated_at: string
          validated_by: string
          validation_priority: boolean
          validation_priority_reason: string
          validation_priority_updated_at: string
          validation_source: string
          year: number
        }[]
      }
      get_equipment_validation_summary: {
        Args: {
          p_filial_id?: string
          p_filial_ids?: string[]
          p_include_sem_filial?: boolean
        }
        Returns: {
          by_filial: Json
          distinct_validated_clients: number
          non_priority_validated: number
          priority_validated: number
          total_validated: number
        }[]
      }
      get_equipment_validators: {
        Args: {
          p_filial_id?: string
          p_filial_ids?: string[]
          p_include_sem_filial?: boolean
        }
        Returns: {
          filial_id: string
          filial_nome: string
          name: string
          user_id: string
          validated_count: number
        }[]
      }
      get_filiais_for_registration: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          nome: string
        }[]
      }
      get_filial_user_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          id: string
          nome: string
          updated_at: string
          user_count: number
        }[]
      }
      get_filial_users: {
        Args: { filial_uuid: string }
        Returns: {
          approval_status: string
          created_at: string
          email: string
          id: string
          name: string
          role: string
        }[]
      }
      get_filtered_consultants: {
        Args: { p_filial_id?: string }
        Returns: {
          filial_id: string
          name: string
          role: string
          user_id: string
        }[]
      }
      get_funnel_metrics_v2: {
        Args: {
          p_client_code?: string
          p_client_name?: string
          p_end_date?: string
          p_filial_id?: string
          p_responsible_user_id?: string
          p_start_date?: string
        }
        Returns: Json
      }
      get_history_transfer_preview: {
        Args: {
          p_filial_id?: string
          p_from?: string
          p_origin: string
          p_role?: string
          p_target: string
          p_to?: string
        }
        Returns: Json
      }
      get_history_transfer_role_periods: {
        Args: { p_origin: string }
        Returns: Json
      }
      get_history_transfer_sales: {
        Args: { p_transfer_id: string }
        Returns: Json
      }
      get_history_transfer_user_filiais: {
        Args: Record<PropertyKey, never>
        Returns: {
          filial_id: string
          filial_nome: string
          user_id: string
        }[]
      }
      get_history_transfer_users: {
        Args: Record<PropertyKey, never>
        Returns: {
          atividades: number
          filial_id: string
          filial_nome: string
          is_active: boolean
          is_approved: boolean
          last_transfer_at: string
          name: string
          user_id: string
        }[]
      }
      get_history_transfers: {
        Args: Record<PropertyKey, never>
        Returns: {
          counts: Json
          created_at: string
          current_holder_id: string
          current_holder_name: string
          id: string
          open_conflicts: number
          origin_filial_nome: string
          origin_name: string
          origin_user_id: string
          period_start: string
          schedule_conflicts: Json
          target_filial_nome: string
          target_name: string
          target_user_id: string
          transferred_by_name: string
        }[]
      }
      get_incomplete_duplicate_task_ids: {
        Args: Record<PropertyKey, never>
        Returns: {
          duplicate_of: string
          task_id: string
        }[]
      }
      get_invitation_by_token: {
        Args: { p_token: string }
        Returns: {
          created_at: string
          email: string
          expires_at: string
          id: string
          status: string
          token: string
        }[]
      }
      get_management_activity_export: {
        Args: {
          p_after_id?: string
          p_client_code?: string
          p_client_name?: string
          p_end_date?: string
          p_filial_atendida?: string
          p_filial_id?: string
          p_kind: string
          p_limit?: number
          p_seller_id?: string
          p_seller_role?: string
          p_start_date?: string
          p_task_types?: string[]
        }
        Returns: {
          checklist_machine: Json
          client: string
          client_code: string
          contact_function: string
          contact_name: string
          email: string
          equipment_quantity: number
          filial: string
          filial_atendida: string
          followup_next_return: string
          followup_notes: string
          followup_status: string
          followup_temperature: string
          is_prospect: boolean
          next_action: string
          next_action_date: string
          observations: string
          opportunity_closed: number
          opportunity_status: string
          opportunity_total: number
          park_machines: Json
          partial_sales_value: number
          phone: string
          property: string
          property_hectares: number
          sales_confirmed: boolean
          sales_type: string
          sales_value: number
          seller_id: string
          seller_name: string
          seller_role: string
          start_date: string
          start_time: string
          status: string
          surveyed_machines: Json
          task_id: string
          task_type: string
          technical_visit: Json
        }[]
      }
      get_management_client_details: {
        Args: {
          p_client_code?: string
          p_client_name?: string
          p_end_date?: string
          p_filial_id?: string
          p_seller_id?: string
          p_seller_role?: string
          p_start_date?: string
          p_task_types?: string[]
        }
        Returns: {
          checklists: number
          client_name: string
          filial: string
          ligacoes: number
          oportunidade_gerada: number
          seller_id: string
          seller_name: string
          seller_role: string
          status_cliente: string
          total_atividades: number
          ultima_atividade: string
          valor_convertido: number
          visitas: number
        }[]
      }
      get_management_product_analysis: {
        Args: {
          p_client_code?: string
          p_client_name?: string
          p_end_date?: string
          p_filial_id?: string
          p_product?: string
          p_start_date?: string
          p_task_types?: string[]
        }
        Returns: {
          clientes_ofertados: number
          oportunidade_gerada: number
          produto: string
          qtd_atividades: number
          taxa_conversao: number
          ticket_medio: number
          ultima_oferta: string
          valor_convertido: number
        }[]
      }
      get_management_seller_summary: {
        Args: {
          p_client_code?: string
          p_client_name?: string
          p_end_date?: string
          p_filial_id?: string
          p_seller_id?: string
          p_seller_role?: string
          p_start_date?: string
          p_task_types?: string[]
        }
        Returns: {
          checklists: number
          clientes_atendidos: number
          filial: string
          ligacoes: number
          oportunidade_gerada: number
          seller_id: string
          seller_name: string
          seller_role: string
          taxa_conversao: number
          total_atividades: number
          ultima_atividade: string
          valor_convertido: number
          visitas: number
        }[]
      }
      get_media_migration_report: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_my_client_detail: {
        Args: {
          p_end?: string
          p_filial_ids?: string[]
          p_key: string
          p_seller?: string
          p_start?: string
        }
        Returns: Json
      }
      get_my_client_summary: {
        Args: {
          p_end?: string
          p_filial_ids?: string[]
          p_key: string
          p_seller?: string
          p_start?: string
        }
        Returns: Json
      }
      get_my_clients: {
        Args: {
          p_end?: string
          p_filial_ids?: string[]
          p_limit?: number
          p_offset?: number
          p_search?: string
          p_seller?: string
          p_start?: string
        }
        Returns: Json
      }
      get_my_clients_sellers: {
        Args: { p_filial_ids?: string[] }
        Returns: Json
      }
      get_my_day_activity_detail: {
        Args: {
          p_block: string
          p_filial_id?: string
          p_filial_ids?: string[]
          p_id: string
          p_user_id: string
        }
        Returns: Json
      }
      get_my_day_commercial_panel: {
        Args: {
          p_end?: string
          p_filial_ids?: string[]
          p_period?: string
          p_start?: string
          p_team?: boolean
        }
        Returns: Json
      }
      get_my_day_details: {
        Args: {
          p_block: string
          p_bucket: string
          p_limit?: number
          p_offset?: number
        }
        Returns: Json
      }
      get_my_day_summary: { Args: Record<PropertyKey, never>; Returns: Json }
      get_my_day_team_summary: {
        Args: { p_filial_id?: string; p_role?: string; p_user_id?: string }
        Returns: Json
      }
      get_my_day_training_progress: {
        Args: { p_filial_id?: string; p_user_id?: string }
        Returns: Json
      }
      get_my_day_user_details: {
        Args: {
          p_block: string
          p_bucket: string
          p_filial_id?: string
          p_filial_ids?: string[]
          p_limit?: number
          p_offset?: number
          p_user_id: string
        }
        Returns: Json
      }
      get_my_day_user_summary: {
        Args: {
          p_filial_id?: string
          p_filial_ids?: string[]
          p_user_id: string
        }
        Returns: Json
      }
      get_performance_by_filial: {
        Args: { p_date_from?: string; p_date_to?: string }
        Returns: {
          checklist: number
          conversion_rate: number
          filial_id: string
          filial_nome: string
          ligacoes: number
          prospects: number
          prospects_value: number
          sales_value: number
          visitas: number
        }[]
      }
      get_performance_by_filial_v2: {
        Args: {
          p_end_date?: string
          p_filial_id?: string
          p_responsible_user_id?: string
          p_start_date?: string
        }
        Returns: {
          checklists: number
          filial_id: string
          filial_nome: string
          ligacoes: number
          prospections: number
          sales_partial_count: number
          sales_partial_value: number
          sales_total_count: number
          sales_total_value: number
          total_activities: number
          unique_clients: number
          visitas: number
        }[]
      }
      get_performance_by_seller: {
        Args: { p_date_from?: string; p_date_to?: string }
        Returns: {
          checklist: number
          conversion_rate: number
          ligacoes: number
          prospects: number
          prospects_value: number
          sales_value: number
          user_id: string
          user_name: string
          user_role: string
          visitas: number
        }[]
      }
      get_performance_by_seller_v2: {
        Args: {
          p_end_date?: string
          p_filial_id?: string
          p_responsible_user_id?: string
          p_start_date?: string
        }
        Returns: {
          checklists: number
          filial_id: string
          filial_nome: string
          ligacoes: number
          prospections: number
          responsible_name: string
          responsible_user_id: string
          sales_partial_count: number
          sales_partial_value: number
          sales_total_count: number
          sales_total_value: number
          total_activities: number
          unique_clients: number
          visitas: number
        }[]
      }
      get_projection_deleted_entry: {
        Args: { p_active_filial: string; p_entry_id: string }
        Returns: {
          entry_id: string
          snapshot: Json
        }[]
      }
      get_projection_deletions: {
        Args: { p_active_filial: string; p_ano: number; p_mes: number }
        Returns: {
          changed_at: string
          entry_id: string
          filial_id: string
          semana: number
          snapshot: Json
        }[]
      }
      get_projection_entries: {
        Args: { p_active_filial: string; p_ano: number; p_mes: number }
        Returns: {
          com_risco: number
          created_at: string
          created_by: string
          entry_id: string
          filial_id: string
          filial_nome: string
          observacao: string
          sem_risco: number
          semana: number
          updated_at: string
          updated_by: string
          version: number
        }[]
      }
      get_projection_filiais: {
        Args: Record<PropertyKey, never>
        Returns: {
          divisional: string
          filial_id: string
          filial_nome: string
        }[]
      }
      get_projection_history: {
        Args: { p_active_filial: string; p_ano: number; p_mes: number }
        Returns: {
          acao: string
          autor: string
          changed_at: string
          com_risco: number
          filial_id: string
          filial_nome: string
          observacao: string
          sem_risco: number
          semana: number
          tipo: string
          valor_anterior: number
        }[]
      }
      get_projection_panel: {
        Args: { p_active_filial: string; p_ano: number; p_mes: number }
        Returns: {
          atualizado_por: string
          divisional: string
          filial_id: string
          filial_nome: string
          meta: number
          s1_com: number
          s1_sem: number
          s2_com: number
          s2_sem: number
          s3_com: number
          s3_sem: number
          s4_com: number
          s4_sem: number
          ultima_atualizacao: string
          ultima_com_risco: number
          ultima_sem_risco: number
          ultima_semana: number
        }[]
      }
      get_prospects_aggregate: {
        Args: {
          p_created_by?: string
          p_end_date?: string
          p_filial?: string
          p_filial_atendida?: string
          p_start_date?: string
          p_task_types?: string[]
        }
        Returns: {
          row_count: number
          total_value: number
        }[]
      }
      get_rac_activity_list: {
        Args: {
          p_divisionals?: string[]
          p_filial_ids?: string[]
          p_kind: string
          p_limit?: number
          p_offset?: number
          p_origin?: string
          p_responsible?: string
          p_revisit?: string
          p_search?: string
          p_stage?: string
        }
        Returns: {
          activity_date: string
          activity_id: string
          client_code: string
          client_name: string
          filial_nome: string
          kind: string
          opportunities: number
          responsible: string
          total_count: number
        }[]
      }
      get_rac_client_businesses: {
        Args: { p_rac_id: string }
        Returns: {
          created_at: string
          id: string
          sold: number
          status: string
          task_id: string
          total: number
        }[]
      }
      get_rac_failures: {
        Args: Record<PropertyKey, never>
        Returns: {
          attempts: number
          error_message: string
          id: string
          last_attempt_at: string
          resolved_at: string
          source_id: string
          source_type: string
        }[]
      }
      get_rac_filial_scope: {
        Args: Record<PropertyKey, never>
        Returns: {
          divisional: string
          filial_id: string
          filial_nome: string
        }[]
      }
      get_rac_indicators: {
        Args: {
          p_divisionals?: string[]
          p_filial_ids?: string[]
          p_origin?: string
          p_responsible?: string
          p_revisit?: string
          p_search?: string
          p_stage?: string
          p_test?: boolean
        }
        Returns: Json
      }
      get_rac_opportunity_history: {
        Args: { p_id: string }
        Returns: {
          activity_date: string
          created_at: string
          crm_opportunity_id: string
          event_type: string
          from_stage: string
          note: string
          task_id: string
          to_stage: string
          visit_schedule_id: string
        }[]
      }
      get_rac_portfolio: {
        Args: {
          p_after_id?: string
          p_divisionals?: string[]
          p_filial_ids?: string[]
          p_limit?: number
          p_origin?: string
          p_responsible?: string
          p_revisit?: string
          p_search?: string
          p_stage?: string
          p_test?: boolean
        }
        Returns: {
          business_open_balance: number
          business_sold: number
          business_status: string
          business_total: number
          client_code: string
          client_key: string
          client_name: string
          client_status: string
          created_at: string
          crm_opportunity_id: string
          family: string
          filial_id: string
          id: string
          loss_reason: string
          machine_key: string
          machine_model: string
          machine_serial: string
          need: string
          origin: string
          origin_client_code: string
          origin_client_name: string
          responsible_user_id: string
          revisited_at: string
          source_task_id: string
          stage: string
          technical_status: string
        }[]
      }
      get_rac_responsibles: {
        Args: { p_divisionals?: string[]; p_filial_ids?: string[] }
        Returns: {
          name: string
          user_id: string
        }[]
      }
      get_rac_schedule_links: {
        Args: { p_schedule_id: string }
        Returns: {
          rac_opportunity_id: string
        }[]
      }
      get_rac_transfer_responsibles: {
        Args: { p_filial: string }
        Returns: {
          name: string
          user_id: string
        }[]
      }
      get_rac_transfer_scope: {
        Args: Record<PropertyKey, never>
        Returns: {
          divisional: string
          filial_id: string
          filial_nome: string
        }[]
      }
      get_received_history: {
        Args: {
          p_holder?: string
          p_limit: number
          p_offset: number
          p_origin: string
          p_search: string
        }
        Returns: Json
      }
      get_received_history_detail: {
        Args: { p_task_id: string }
        Returns: Json
      }
      get_received_history_holders: {
        Args: Record<PropertyKey, never>
        Returns: {
          filial_nome: string
          holder_id: string
          holder_name: string
          origens: number
        }[]
      }
      get_received_history_sources: {
        Args: { p_holder?: string }
        Returns: {
          counts: Json
          origin_filial_nome: string
          origin_name: string
          origin_user_id: string
          period_start: string
          transfer_id: string
          transferred_at: string
        }[]
      }
      get_report_unique_clients: {
        Args: {
          p_end_date: string
          p_filial_ids?: string[]
          p_start_date: string
          p_user_ids?: string[]
        }
        Returns: number
      }
      get_reports_dataset_v2: {
        Args: {
          p_client_code?: string
          p_client_name?: string
          p_end_date?: string
          p_filial_id?: string
          p_limit?: number
          p_offset?: number
          p_responsible_user_id?: string
          p_start_date?: string
        }
        Returns: Json
      }
      get_sales_breakdown: {
        Args: {
          p_created_by?: string
          p_end_date?: string
          p_filial?: string
          p_filial_atendida?: string
          p_start_date?: string
          p_task_types?: string[]
        }
        Returns: {
          row_count: number
          sales_type: string
          total_partial_value: number
          total_value: number
        }[]
      }
      get_sales_funnel_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          contatos: number
          prospects: number
          vendas: number
          vendas_parciais: number
          vendas_perdidas: number
        }[]
      }
      get_secure_client_data: {
        Args: Record<PropertyKey, never>
        Returns: {
          access_level: string
          created_at: string
          email: string
          id: string
          is_masked: boolean
          name: string
          notes: string
          phone: string
          session_date: string
          stage: string
        }[]
      }
      get_secure_clients: {
        Args: Record<PropertyKey, never>
        Returns: {
          access_level: string
          created_at: string
          created_by: string
          email: string
          id: string
          is_masked: boolean
          name: string
          notes: string
          phone: string
          session_date: string
          stage: string
        }[]
      }
      get_secure_clients_enhanced: {
        Args: Record<PropertyKey, never>
        Returns: {
          access_level: string
          archive_reason: string
          archived: boolean
          archived_at: string
          attachments: string[]
          budget_date: string
          created_at: string
          created_by: string
          email: string
          gallery_date: string
          id: string
          is_contact_masked: boolean
          name: string
          notes: string
          phone: string
          preview_date: string
          return_date: string
          session_date: string
          session_type: string
          stage: string
          updated_at: string
          voucher_date: string
          workflow_status: string
        }[]
      }
      get_secure_clients_with_masking: {
        Args: Record<PropertyKey, never>
        Returns: {
          access_level: string
          archive_reason: string
          archived: boolean
          archived_at: string
          attachments: string[]
          budget_date: string
          created_at: string
          created_by: string
          email: string
          gallery_date: string
          id: string
          is_data_masked: boolean
          name: string
          notes: string
          phone: string
          preview_date: string
          return_date: string
          session_date: string
          session_type: string
          stage: string
          updated_at: string
          voucher_date: string
          workflow_status: string
        }[]
      }
      get_secure_customer_data_enhanced: {
        Args: Record<PropertyKey, never>
        Returns: {
          access_level: string
          check_in_location: Json
          client: string
          clientcode: string
          created_at: string
          created_by: string
          documents: string[]
          email: string
          end_date: string
          end_time: string
          equipment_list: Json
          equipment_quantity: number
          family_product: string
          filial: string
          final_km: number
          id: string
          initial_km: number
          is_masked: boolean
          is_prospect: boolean
          name: string
          observations: string
          partial_sales_value: number
          phone: string
          photos: string[]
          priority: string
          property: string
          propertyhectares: number
          prospect_notes: string
          responsible: string
          sales_confirmed: boolean
          sales_type: string
          sales_value: number
          start_date: string
          start_time: string
          status: string
          task_type: string
          updated_at: string
        }[]
      }
      get_secure_customer_data_view: {
        Args: Record<PropertyKey, never>
        Returns: {
          client: string
          created_at: string
          created_by: string
          email: string
          end_date: string
          filial: string
          id: string
          is_data_masked: boolean
          name: string
          phone: string
          priority: string
          responsible: string
          sales_value: number
          start_date: string
          status: string
          task_type: string
        }[]
      }
      get_secure_customer_data_with_rls: {
        Args: Record<PropertyKey, never>
        Returns: {
          access_level: string
          check_in_location: Json
          client: string
          clientcode: string
          created_at: string
          created_by: string
          documents: string[]
          email: string
          end_date: string
          end_time: string
          equipment_list: Json
          equipment_quantity: number
          family_product: string
          filial: string
          final_km: number
          id: string
          initial_km: number
          is_masked: boolean
          is_prospect: boolean
          name: string
          observations: string
          partial_sales_value: number
          phone: string
          photos: string[]
          priority: string
          property: string
          propertyhectares: number
          prospect_notes: string
          responsible: string
          sales_confirmed: boolean
          sales_type: string
          sales_value: number
          start_date: string
          start_time: string
          status: string
          task_type: string
          updated_at: string
        }[]
      }
      get_secure_export_data: {
        Args: {
          end_date_param?: string
          filial_filter_param?: string
          start_date_param?: string
        }
        Returns: {
          client: string
          created_at: string
          email: string
          end_date: string
          filial: string
          id: string
          name: string
          phone: string
          property: string
          responsible: string
          sales_value: number
          start_date: string
          status: string
          task_type: string
        }[]
      }
      get_secure_sales_data: {
        Args: { include_high_value?: boolean }
        Returns: {
          access_granted: boolean
          is_high_value: boolean
          masked_value: string
          sales_type: string
          sales_value: number
          task_id: string
        }[]
      }
      get_secure_task_by_id: {
        Args: { p_filial_id?: string; p_task_id: string }
        Returns: {
          access_level: string
          check_in_location: Json
          checklist_machine: Json
          client: string
          clientcode: string
          created_at: string
          created_by: string
          email: string
          end_date: string
          end_time: string
          equipment_list: Json
          equipment_quantity: number
          family_product: string
          filial: string
          filial_atendida: string
          final_km: number
          id: string
          initial_km: number
          is_customer_data_protected: boolean
          is_prospect: boolean
          name: string
          observations: string
          partial_sales_value: number
          phone: string
          priority: string
          property: string
          propertyhectares: number
          prospect_notes: string
          responsible: string
          sales_confirmed: boolean
          sales_type: string
          sales_value: number
          start_date: string
          start_time: string
          status: string
          task_type: string
          updated_at: string
        }[]
      }
      get_secure_task_data: {
        Args: { task_id_param: string }
        Returns: {
          client: string
          email: string
          filial: string
          id: string
          is_masked: boolean
          name: string
          property: string
          responsible: string
          sales_value: number
        }[]
      }
      get_secure_task_media: {
        Args: { p_task_id: string }
        Returns: {
          documents: string[]
          photos: string[]
          technical_visit_data: Json
        }[]
      }
      get_secure_tasks_enhanced: {
        Args: { limit_count?: number; offset_count?: number }
        Returns: {
          access_level: string
          client: string
          created_at: string
          created_by: string
          email: string
          end_date: string
          filial: string
          id: string
          is_masked: boolean
          is_prospect: boolean
          name: string
          observations: string
          phone: string
          priority: string
          property: string
          responsible: string
          sales_confirmed: boolean
          sales_type: string
          sales_value: number
          start_date: string
          status: string
          task_type: string
        }[]
      }
      get_secure_tasks_new_with_customer_protection: {
        Args: Record<PropertyKey, never>
        Returns: {
          access_level: string
          cliente_email: string
          cliente_nome: string
          created_at: string
          data: string
          filial: string
          id: string
          is_customer_data_masked: boolean
          notas: string
          tipo: string
          updated_at: string
          vendedor_id: string
        }[]
      }
      get_secure_tasks_paginated: {
        Args: { p_filial_id?: string; p_limit?: number; p_offset?: number }
        Returns: {
          access_level: string
          check_in_location: Json
          client: string
          clientcode: string
          created_at: string
          created_by: string
          email: string
          end_date: string
          end_time: string
          equipment_quantity: number
          family_product: string
          filial: string
          filial_atendida: string
          final_km: number
          id: string
          initial_km: number
          is_customer_data_protected: boolean
          is_prospect: boolean
          name: string
          observations: string
          partial_sales_value: number
          phone: string
          priority: string
          property: string
          propertyhectares: number
          prospect_notes: string
          responsible: string
          sales_confirmed: boolean
          sales_type: string
          sales_value: number
          start_date: string
          start_time: string
          status: string
          task_type: string
          technical_funnel_stage: string
          technical_visit_data: Json
          updated_at: string
        }[]
      }
      get_secure_tasks_paginated_filtered: {
        Args: {
          p_created_by?: string
          p_end_date?: string
          p_filial?: string
          p_filial_atendida?: string
          p_limit?: number
          p_offset?: number
          p_start_date?: string
          p_task_types?: string[]
        }
        Returns: {
          client: string
          created_at: string
          created_by: string
          end_date: string
          filial: string
          filial_atendida: string
          id: string
          is_prospect: boolean
          partial_sales_value: number
          responsible: string
          sales_confirmed: boolean
          sales_type: string
          sales_value: number
          start_date: string
          status: string
          task_type: string
          total_count: number
          updated_at: string
        }[]
      }
      get_secure_user_directory: {
        Args: Record<PropertyKey, never>
        Returns: {
          approval_status: string
          created_at: string
          email: string
          filial_id: string
          filial_nome: string
          id: string
          is_masked: boolean
          name: string
          role: string
          updated_at: string
          user_id: string
        }[]
      }
      get_security_audit_log_summary: {
        Args: { p_since?: string }
        Returns: {
          max_created_at: string
          min_created_at: string
          total_count: number
        }[]
      }
      get_security_dashboard_data: {
        Args: Record<PropertyKey, never>
        Returns: {
          alert_level: string
          description: string
          metric_name: string
          metric_value: number
        }[]
      }
      get_security_metrics_24h: {
        Args: Record<PropertyKey, never>
        Returns: {
          bulk_export_events: number
          customer_access_events: number
          high_risk_events: number
          total_events: number
        }[]
      }
      get_service_opportunities_details: {
        Args: {
          p_client?: string
          p_end_date?: string
          p_filial_id?: string
          p_jd_status?: string
          p_limit?: number
          p_machine_type?: string
          p_offset?: number
          p_seller_id?: string
          p_seller_role?: string
          p_service_type?: string
          p_severity?: string
          p_start_date?: string
        }
        Returns: {
          checklist_date: string
          client_code: string
          client_name: string
          filial_nome: string
          item_name: string
          jd_status: string
          machine_hours: string
          machine_model: string
          machine_serial: string
          machine_type: string
          machine_year: string
          observation: string
          response_status: string
          seller_id: string
          seller_name: string
          seller_role: string
          service_type: string
          severity: string
          task_id: string
          total_count: number
        }[]
      }
      get_service_opportunities_summary: {
        Args: {
          p_client?: string
          p_end_date?: string
          p_filial_id?: string
          p_machine_type?: string
          p_seller_id?: string
          p_seller_role?: string
          p_service_type?: string
          p_severity?: string
          p_start_date?: string
        }
        Returns: Json
      }
      get_supervisor_filial_id: { Args: { p_user_id: string }; Returns: string }
      get_supervisor_filial_tasks: {
        Args: Record<PropertyKey, never>
        Returns: {
          access_level: string
          check_in_location: Json
          client: string
          clientcode: string
          created_at: string
          created_by: string
          documents: string[]
          email: string
          end_date: string
          end_time: string
          equipment_list: Json
          equipment_quantity: number
          family_product: string
          filial: string
          final_km: number
          id: string
          initial_km: number
          is_customer_data_protected: boolean
          is_prospect: boolean
          name: string
          observations: string
          partial_sales_value: number
          phone: string
          photos: string[]
          priority: string
          property: string
          propertyhectares: number
          prospect_notes: string
          responsible: string
          sales_confirmed: boolean
          sales_type: string
          sales_value: number
          start_date: string
          start_time: string
          status: string
          task_type: string
          updated_at: string
        }[]
      }
      get_task_details: {
        Args: { task_id_param: string }
        Returns: {
          check_in_location: Json
          documents: string[]
          email: string
          equipment_list: Json
          observations: string
          phone: string
          photos: string[]
        }[]
      }
      get_task_opportunity_snapshot: {
        Args: { p_task_id: string }
        Returns: Json
      }
      get_task_type_counts: {
        Args: {
          p_created_by?: string
          p_end_date?: string
          p_filial?: string
          p_filial_atendida?: string
          p_start_date?: string
          p_task_types?: string[]
        }
        Returns: {
          row_count: number
          task_type: string
        }[]
      }
      get_tasks_metrics_v2: {
        Args: {
          p_end_date?: string
          p_filial_id?: string
          p_responsible_user_id?: string
          p_start_date?: string
        }
        Returns: Json
      }
      get_tasks_optimized: {
        Args: Record<PropertyKey, never>
        Returns: {
          access_level: string
          client: string
          created_at: string
          created_by: string
          end_date: string
          filial: string
          id: string
          name: string
          priority: string
          property: string
          responsible: string
          sales_value: number
          start_date: string
          status: string
          task_type: string
        }[]
      }
      get_training_goal: {
        Args: Record<PropertyKey, never>
        Returns: {
          deadline: string
          execution_percent: number
          pending_hours: number
          realized_hours: number
          total_hours: number
        }[]
      }
      get_trainings_stats: {
        Args: {
          p_end_date?: string
          p_filial_id?: string
          p_start_date?: string
          p_status?: string
          p_user_id?: string
        }
        Returns: Json
      }
      get_user_directory_with_fallback: {
        Args: Record<PropertyKey, never>
        Returns: {
          approval_status: string
          created_at: string
          email: string
          filial_id: string
          filial_nome: string
          id: string
          is_masked: boolean
          name: string
          role: string
          updated_at: string
          user_id: string
        }[]
      }
      get_user_filial_id: { Args: Record<PropertyKey, never>; Returns: string }
      get_user_filial_ids: { Args: { p_user_id?: string }; Returns: string[] }
      get_user_filial_ids_internal: {
        Args: { p_user_id: string }
        Returns: string[]
      }
      get_user_role: { Args: Record<PropertyKey, never>; Returns: string }
      get_user_security_level: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_weekly_followups_agenda: {
        Args: {
          p_client_code?: string
          p_client_name?: string
          p_end_date: string
          p_filial_id?: string
          p_responsible_user_id?: string
          p_start_date: string
        }
        Returns: {
          checklists: number
          day: string
          ligacoes: number
          total_activities: number
          unique_clients: number
          visitas: number
        }[]
      }
      gvps_actor_level: { Args: Record<PropertyKey, never>; Returns: string }
      gvps_has_role_change_grant: {
        Args: { p_role: string; p_target: string }
        Returns: boolean
      }
      gvps_is_internal_process: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      import_training_base: {
        Args: { p_cycle_id: string; p_file_name: string; p_rows: Json }
        Returns: Json
      }
      internal_cleanup_security_logs_cron: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      is_active_approved_user: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      is_admin_by_email: { Args: { check_email: string }; Returns: boolean }
      is_high_value_task: { Args: { sales_value: number }; Returns: boolean }
      is_manager: { Args: { _user_id: string }; Returns: boolean }
      is_media_task_owner: { Args: { p_name: string }; Returns: boolean }
      is_user_admin: { Args: { _user_id: string }; Returns: boolean }
      jd_audit_append: {
        Args: { p_import_id: string; p_rows: Json }
        Returns: number
      }
      jd_audit_cancel: { Args: { p_import_id: string }; Returns: undefined }
      jd_audit_conclude: { Args: { p_import_id: string }; Returns: Json }
      jd_audit_start: {
        Args: {
          p_filename: string
          p_sheet_name: string
          p_total_linhas: number
        }
        Returns: string
      }
      jd_audit_status_of: { Args: { p_task_id: string }; Returns: string }
      jd_audit_validate_rows: {
        Args: { p_rows: Json }
        Returns: {
          chassi_ficha: string
          chassi_planilha: string
          problema: string
          row_number: number
          task_id: string
        }[]
      }
      jd_classify_checklists: {
        Args: { p_task_ids: string[] }
        Returns: {
          jd_status: string
          task_id: string
        }[]
      }
      jd_import_append: {
        Args: { p_batch_id: string; p_chassis: string[] }
        Returns: Json
      }
      jd_import_conclude: { Args: { p_batch_id: string }; Returns: Json }
      jd_import_start: {
        Args: { p_filename: string; p_total_linhas: number }
        Returns: string
      }
      log_client_data_access:
        | {
            Args: {
              access_type?: string
              client_count?: number
              masked_count?: number
            }
            Returns: undefined
          }
        | {
            Args: {
              access_type?: string
              accessed_fields?: string[]
              client_id: string
            }
            Returns: undefined
          }
      log_customer_contact_access: {
        Args: {
          access_type?: string
          customer_count?: number
          masked_count?: number
        }
        Returns: undefined
      }
      log_customer_data_access:
        | {
            Args: {
              access_type?: string
              customer_count?: number
              masked_count?: number
            }
            Returns: undefined
          }
        | {
            Args: {
              access_type?: string
              additional_metadata?: Json
              customer_count?: number
            }
            Returns: undefined
          }
      log_customer_data_access_enhanced: {
        Args: {
          has_sensitive_data?: boolean
          operation_type?: string
          sales_value?: number
          table_name: string
        }
        Returns: undefined
      }
      log_high_risk_activity: {
        Args: {
          activity_type: string
          additional_data?: Json
          risk_level?: number
        }
        Returns: undefined
      }
      log_security_event: {
        Args: { event_type: string; metadata?: Json; target_user_id?: string }
        Returns: undefined
      }
      log_sensitive_data_access: {
        Args: {
          access_type?: string
          resource_id?: string
          resource_type: string
        }
        Returns: undefined
      }
      log_sensitive_data_operation: {
        Args: {
          additional_metadata?: Json
          operation_type: string
          resource_id?: string
          resource_type: string
        }
        Returns: undefined
      }
      log_sensitive_operation: {
        Args: {
          additional_metadata?: Json
          operation_type: string
          resource_id?: string
          resource_type: string
        }
        Returns: undefined
      }
      map_checklist_item_to_service: {
        Args: { p_item: string }
        Returns: string
      }
      map_task_status_to_followup_status: {
        Args: { p_status: string }
        Returns: Database["public"]["Enums"]["followup_status"]
      }
      map_task_type_to_followup_activity: {
        Args: { p_task_type: string }
        Returns: Database["public"]["Enums"]["followup_activity_type"]
      }
      mask_client_name: {
        Args: { can_view: boolean; name_input: string }
        Returns: string
      }
      mask_customer_email: {
        Args: {
          email: string
          is_owner: boolean
          is_same_filial: boolean
          user_role: string
        }
        Returns: string
      }
      mask_customer_name: {
        Args: {
          is_owner: boolean
          is_same_filial: boolean
          name: string
          user_role: string
        }
        Returns: string
      }
      mask_email: {
        Args: { can_view: boolean; email_input: string }
        Returns: string
      }
      mask_phone: {
        Args: { can_view: boolean; phone_input: string }
        Returns: string
      }
      mask_phone_number: {
        Args: { is_owner: boolean; phone: string; user_role: string }
        Returns: string
      }
      mask_sensitive_data: {
        Args: {
          data_value: string
          field_type: string
          user_has_access: boolean
        }
        Returns: string
      }
      migrate_tasks_to_new_structure: {
        Args: Record<PropertyKey, never>
        Returns: {
          action: string
          client_name: string
          new_task_id: string
          old_task_id: string
          status: string
        }[]
      }
      monitor_bulk_client_access: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      monitor_customer_data_access: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      monitor_high_risk_customer_access: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      monitor_high_value_access: {
        Args: Record<PropertyKey, never>
        Returns: {
          event_type: string
          last_24h: number
          risk_level: string
          user_count: number
        }[]
      }
      monitor_high_value_sales_access: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      monitor_session_security: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      monitor_tasks_new_unauthorized_access: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      monitor_unauthorized_customer_access: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      my_day_assert_target: {
        Args: { p_filial_id?: string; p_user_id: string }
        Returns: {
          filial_id: string
          is_self: boolean
          role: string
          user_id: string
        }[]
      }
      my_day_context: {
        Args: Record<PropertyKey, never>
        Returns: {
          is_weekend: boolean
          role: string
          today: string
          user_id: string
          week_end: string
          week_start: string
        }[]
      }
      my_day_details_build: {
        Args: {
          p_block: string
          p_bucket: string
          p_filial_ids?: string[]
          p_limit: number
          p_offset: number
          p_user_id: string
        }
        Returns: Json
      }
      my_day_role_of: { Args: { p_user_id: string }; Returns: string }
      my_day_scope: {
        Args: Record<PropertyKey, never>
        Returns: {
          filial_id: string
          role: string
          scope: string
          user_id: string
        }[]
      }
      my_day_scope_v2: {
        Args: Record<PropertyKey, never>
        Returns: {
          filial_id: string
          filial_ids: string[]
          role: string
          scope: string
          user_id: string
        }[]
      }
      my_day_summary_build: {
        Args: { p_filial_ids?: string[]; p_role: string; p_user_id: string }
        Returns: Json
      }
      normalize_chassis: { Args: { p: string }; Returns: string }
      notification_dispatch_history: {
        Args: { p_limit?: number }
        Returns: {
          channel: string
          created_at: string
          email: string
          error: string
          id: string
          is_test: boolean
          kind: string
          status: string
          user_name: string
        }[]
      }
      notification_preview: {
        Args: { p_kind: string; p_user_id?: string }
        Returns: Json
      }
      notification_recipients_preview: {
        Args: Record<PropertyKey, never>
        Returns: {
          filial_nome: string
          name: string
          operational_function: string
          scope: string
          user_id: string
        }[]
      }
      notification_send_test: { Args: { p_kind: string }; Returns: number }
      notification_settings_get: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      notification_settings_save: { Args: { p: Json }; Returns: Json }
      notification_users_without_email: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          filial_nome: string
          name: string
          user_id: string
        }[]
      }
      notifications_list: {
        Args: { p_limit?: number }
        Returns: {
          created_at: string
          id: string
          is_test: boolean
          kind: string
          link: string
          payload: Json
          read_at: string
          scope: string
          title: string
        }[]
      }
      notifications_mark_read: {
        Args: { p_all?: boolean; p_ids?: string[] }
        Returns: number
      }
      notifications_unread_count: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      pops_assign_rac_by_client: {
        Args: {
          p_notes?: string
          p_pops_client_code: string
          p_program_id: string
          p_rac_user_id: string
        }
        Returns: Json
      }
      pops_assign_rac_machines: {
        Args: {
          p_force?: boolean
          p_machine_ids: string[]
          p_rac_user_id: string
        }
        Returns: Json
      }
      pops_can_read_machine: {
        Args: { p_pops_machine_id: string }
        Returns: boolean
      }
      pops_complete_machine: {
        Args: {
          p_filial_id?: string
          p_machine_id: string
          p_os_number: string
          p_service_id: string
        }
        Returns: Json
      }
      pops_confirm_import_batch: { Args: { p_batch_id: string }; Returns: Json }
      pops_create_import_batch: {
        Args: {
          p_column_map: Json
          p_file_name: string
          p_program_id: string
          p_rows: Json
        }
        Returns: string
      }
      pops_executor_results: {
        Args: {
          p_executed_by?: string
          p_filial_id?: string
          p_platform?: string
          p_program_id: string
        }
        Returns: Json
      }
      pops_goal_summary: {
        Args: { p_filial_id?: string; p_program_id: string }
        Returns: Json
      }
      pops_import_distribution: { Args: { p_batch_id: string }; Returns: Json }
      pops_import_rows_list: {
        Args: {
          p_batch_id: string
          p_limit?: number
          p_offset?: number
          p_resolution?: string
          p_search?: string
          p_status?: string
        }
        Returns: Json
      }
      pops_import_summary: { Args: { p_batch_id: string }; Returns: Json }
      pops_is_manager: { Args: Record<PropertyKey, never>; Returns: boolean }
      pops_match_import_batch: { Args: { p_batch_id: string }; Returns: Json }
      pops_norm_code: { Args: { p_text: string }; Returns: string }
      pops_norm_place: { Args: { p: string }; Returns: string }
      pops_norm_serial: { Args: { p_text: string }; Returns: string }
      pops_portfolio_client_machines: {
        Args: {
          p_client_key: string
          p_filial_id?: string
          p_program_id: string
        }
        Returns: Json
      }
      pops_portfolio_clients: {
        Args: {
          p_filial_id?: string
          p_limit?: number
          p_model?: string
          p_offset?: number
          p_platform?: string
          p_program_id: string
          p_search?: string
          p_serial?: string
        }
        Returns: Json
      }
      pops_recalc_filiais: { Args: { p_program_id: string }; Returns: number }
      pops_resolve_import_row: {
        Args: {
          p_action: string
          p_equipment_id?: string
          p_notes?: string
          p_row_id: string
        }
        Returns: Json
      }
      pops_scope: { Args: Record<PropertyKey, never>; Returns: Json }
      pops_user_enabled: { Args: Record<PropertyKey, never>; Returns: boolean }
      projection_delete_entry: {
        Args: {
          p_active_filial: string
          p_entry_id: string
          p_expected_version: number
          p_reason: string
        }
        Returns: string
      }
      projection_filial_in: { Args: { p_filial: string }; Returns: boolean }
      projection_is_admin: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      projection_role_ok: { Args: Record<PropertyKey, never>; Returns: boolean }
      projection_save_entry: {
        Args: {
          p_active_filial: string
          p_ano: number
          p_com_risco: number
          p_expected_version?: number
          p_filial: string
          p_mes: number
          p_observacao: string
          p_sem_risco: number
          p_semana: number
        }
        Returns: string
      }
      projection_scope: { Args: { p_filial_id: string }; Returns: string[] }
      projection_set_divisional: {
        Args: { p_divisional: string; p_filial: string; p_incluida: boolean }
        Returns: undefined
      }
      projection_upsert_goals: {
        Args: { p_origem?: string; p_rows: Json }
        Returns: number
      }
      rac_assign: { Args: { p_ids: string[]; p_user: string }; Returns: number }
      rac_link_schedule: {
        Args: { p_ids: string[]; p_schedule_id: string }
        Returns: number
      }
      rac_register_activity: {
        Args: { p_lines: Json; p_task_id: string }
        Returns: number
      }
      rac_retry_failures: { Args: { p_ids?: string[] }; Returns: number }
      rac_set_client: {
        Args: { p_client_code: string; p_ids: string[] }
        Returns: number
      }
      rac_transfer: {
        Args: { p_filial?: string; p_ids: string[]; p_user?: string }
        Returns: number
      }
      resolve_client_name_conflict: {
        Args: { p_id: string; p_new_name: string; p_resolution_type?: string }
        Returns: {
          active: boolean
          client_code: string
          client_code_norm: string
          client_code_root: string | null
          client_name: string
          client_name_norm: string
          created_at: string
          establishment_code: string | null
          id: string
          import_batch_id: string | null
          name_conflict: boolean
          name_variants: NonNullable<Json>
          source: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "clients_master"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      resolve_history_transfer_schedule: {
        Args: {
          p_new_date: string
          p_schedule_id: string
          p_transfer_id: string
        }
        Returns: boolean
      }
      resolve_primary_user_id: { Args: { p_user_id: string }; Returns: string }
      save_training_assignment: {
        Args: { p_cycle_id: string; p_row: Json }
        Returns: string
      }
      save_training_cycle: {
        Args: {
          p_active?: boolean
          p_end_date?: string
          p_id?: string
          p_name?: string
          p_start_date?: string
        }
        Returns: string
      }
      search_client_equipment: {
        Args: {
          p_client_code?: string
          p_client_name?: string
          p_serial?: string
        }
        Returns: {
          client_code: string
          client_name: string
          created_at: string
          filial_id: string
          hours: number
          id: string
          import_batch_id: string
          last_validation_at: string
          machine_status: string
          machine_type: string
          model: string
          observation: string
          product_raw: string
          puk_status: string
          serial_chassis: string
          updated_at: string
          validated_by: string
          validation_priority: boolean
          validation_priority_reason: string
          validation_priority_updated_at: string
          validation_source: string
          year: number
        }[]
      }
      search_clients: {
        Args: { p_limit?: number; p_query: string }
        Returns: {
          client_code: string
          client_name: string
        }[]
      }
      search_clients_for_campaigns: {
        Args: { p_query: string }
        Returns: {
          client_code: string
          client_name: string
          source: string
        }[]
      }
      search_scoped_clients: {
        Args: { p_filial_id?: string; p_limit?: number; p_query: string }
        Returns: {
          client_code: string
          client_name: string
        }[]
      }
      secure_delete_task: { Args: { task_id_param: string }; Returns: Json }
      secure_log_security_event: {
        Args: {
          event_type_param: string
          metadata_param?: Json
          risk_score_param?: number
          user_id_param?: string
        }
        Returns: undefined
      }
      secure_update_profile: {
        Args: { profile_id_param: string; updates: Json }
        Returns: Json
      }
      seed_clients_master_legacy: {
        Args: { p_batch_id?: string }
        Returns: number
      }
      set_user_filiais: {
        Args: { filial_ids: string[]; target_user_id: string }
        Returns: Json
      }
      show_limit: { Args: Record<PropertyKey, never>; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      simple_is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      simple_is_manager: { Args: Record<PropertyKey, never>; Returns: boolean }
      simple_user_role: { Args: Record<PropertyKey, never>; Returns: string }
      supervisor_task_filial_ok: {
        Args: { p_filial: string; p_filial_id?: string }
        Returns: boolean
      }
      test_supervisor_opportunity_access: {
        Args: { p_supervisor_id: string }
        Returns: {
          both_approved: boolean
          cliente_nome: string
          filial: string
          filials_match: boolean
          has_role_supervisor: boolean
          opportunity_id: string
          should_see: boolean
          supervisor_filial: string
          task_creator_filial: string
          task_creator_id: string
          task_creator_name: string
        }[]
      }
      update_user_filial_secure: {
        Args: { new_filial_id: string; target_user_id: string }
        Returns: Json
      }
      update_user_role_secure: {
        Args: { new_role: string; target_user_id: string }
        Returns: undefined
      }
      user_can_access_filial: {
        Args: { p_filial_id: string; p_user_id?: string }
        Returns: boolean
      }
      user_can_access_filial_nome: {
        Args: { p_nome: string }
        Returns: boolean
      }
      user_same_filial: { Args: { target_user_id: string }; Returns: boolean }
      validate_and_sanitize_input: {
        Args: { input_data: Json; validation_rules?: Json }
        Returns: Json
      }
      validate_and_sanitize_task_input: {
        Args: { input_data: Json }
        Returns: Json
      }
      validate_client_equipment: {
        Args: {
          p_clear_hours?: boolean
          p_clear_year?: boolean
          p_client_code?: string
          p_equipment_id: string
          p_filial_id?: string
          p_hours?: number
          p_machine_status?: string
          p_mark_validated?: boolean
          p_model?: string
          p_observation?: string
          p_serial_chassis?: string
          p_year?: number
        }
        Returns: {
          client_code: string | null
          client_name: string
          created_at: string
          created_by: string | null
          filial_id: string | null
          hours: number | null
          id: string
          import_batch_id: string | null
          last_validation_at: string | null
          machine_status: string
          machine_type: string | null
          model: string | null
          observation: string | null
          previous_client_code: string | null
          previous_client_name: string | null
          product_raw: string | null
          puk_status: string | null
          serial_chassis: string | null
          transfer_history: Json | null
          transfer_observation: string | null
          transferred_at: string | null
          transferred_by: string | null
          updated_at: string
          validated_by: string | null
          validation_filial_at: string | null
          validation_filial_id: string | null
          validation_filial_pending: boolean
          validation_filial_source: string | null
          validation_priority: boolean
          validation_priority_reason: string | null
          validation_priority_updated_at: string | null
          validation_source: string | null
          year: number | null
        }[]
        SetofOptions: {
          from: "*"
          to: "client_equipment"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      validate_client_input: { Args: { input_data: Json }; Returns: boolean }
      validate_data_integrity: {
        Args: Record<PropertyKey, never>
        Returns: {
          check_name: string
          count: number
          details: string
          status: string
        }[]
      }
      validate_task_input: { Args: { input_data: Json }; Returns: boolean }
      verify_customer_data_security: {
        Args: Record<PropertyKey, never>
        Returns: {
          has_rls: boolean
          is_secure: boolean
          policy_count: number
          recommendation: string
          table_name: string
        }[]
      }
    }
    Enums: {
      app_role:
        | "manager"
        | "supervisor"
        | "rac"
        | "consultant"
        | "sales_consultant"
        | "technical_consultant"
        | "admin"
        | "cpa"
        | "csa"
      client_temperature: "frio" | "morno" | "quente"
      employment_status: "active" | "inactive"
      followup_activity_type:
        | "visita"
        | "ligacao"
        | "checklist"
        | "reuniao"
        | "outro"
        | "visita_tecnica"
      followup_priority: "baixa" | "media" | "alta"
      followup_status: "pendente" | "concluido" | "cancelado" | "reagendado"
      goal_activity_type: "visita" | "ligacao"
      goal_period_type: "daily" | "weekly"
      pops_import_status: "rascunho" | "processado" | "confirmado" | "cancelado"
      pops_machine_status: "foco" | "em_andamento" | "servicada"
      pops_match_status:
        | "PENDENTE"
        | "MATCH_EXATO"
        | "REVISAR"
        | "NAO_ENCONTRADA"
        | "DUPLICADA_NA_BASE"
        | "JA_NO_POPS"
      pops_row_resolution:
        | "pendente"
        | "confirmado"
        | "vinculado_manual"
        | "ignorado"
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
    Enums: {
      app_role: [
        "manager",
        "supervisor",
        "rac",
        "consultant",
        "sales_consultant",
        "technical_consultant",
        "admin",
        "cpa",
        "csa",
      ],
      client_temperature: ["frio", "morno", "quente"],
      employment_status: ["active", "inactive"],
      followup_activity_type: [
        "visita",
        "ligacao",
        "checklist",
        "reuniao",
        "outro",
        "visita_tecnica",
      ],
      followup_priority: ["baixa", "media", "alta"],
      followup_status: ["pendente", "concluido", "cancelado", "reagendado"],
      goal_activity_type: ["visita", "ligacao"],
      goal_period_type: ["daily", "weekly"],
      pops_import_status: ["rascunho", "processado", "confirmado", "cancelado"],
      pops_machine_status: ["foco", "em_andamento", "servicada"],
      pops_match_status: [
        "PENDENTE",
        "MATCH_EXATO",
        "REVISAR",
        "NAO_ENCONTRADA",
        "DUPLICADA_NA_BASE",
        "JA_NO_POPS",
      ],
      pops_row_resolution: [
        "pendente",
        "confirmado",
        "vinculado_manual",
        "ignorado",
      ],
    },
  },
} as const
