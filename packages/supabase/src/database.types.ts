export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: { extensions?: Json; operationName?: string; query?: string; variables?: Json };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      agent_keys: {
        Row: {
          agent_id: string;
          created_at: string;
          id: string;
          key_hash: string;
          prefix: string;
          revoked_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          agent_id: string;
          created_at?: string;
          id?: string;
          key_hash: string;
          prefix: string;
          revoked_at?: string | null;
        };
        Update: {
          agent_id?: string;
          created_at?: string;
          id?: string;
          key_hash?: string;
          prefix?: string;
          revoked_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'agent_keys_agent_id_fkey';
            columns: ['agent_id'];
            isOneToOne: false;
            referencedRelation: 'agents';
            referencedColumns: ['id'];
          },
        ];
      };
      agents: {
        Row: {
          created_at: string;
          id: string;
          last_seen_at: string | null;
          name: string;
          owner_id: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          last_seen_at?: string | null;
          name: string;
          owner_id: string;
          status?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          last_seen_at?: string | null;
          name?: string;
          owner_id?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'agents_owner_id_fkey';
            columns: ['owner_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      approvals: {
        Row: {
          action: NonNullable<Json>;
          agent_id: string;
          created_at: string;
          decided_at: string | null;
          expires_at: string;
          id: string;
          reason_codes: string[];
          risk_score: number | null;
          status: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          action: NonNullable<Json>;
          agent_id: string;
          created_at?: string;
          decided_at?: string | null;
          expires_at?: string;
          id?: string;
          reason_codes?: string[];
          risk_score?: number | null;
          status?: string;
          user_id: string;
        };
        Update: {
          action?: NonNullable<Json>;
          agent_id?: string;
          created_at?: string;
          decided_at?: string | null;
          expires_at?: string;
          id?: string;
          reason_codes?: string[];
          risk_score?: number | null;
          status?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'approvals_agent_id_fkey';
            columns: ['agent_id'];
            isOneToOne: false;
            referencedRelation: 'agents';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'approvals_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      counterparties: {
        Row: {
          created_at: string;
          id: string;
          owner_id: string;
          silent_limit_cents: number | null;
          target_user_id: string;
          transfer_count: number;
          trust: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          owner_id: string;
          silent_limit_cents?: number | null;
          target_user_id: string;
          transfer_count?: number;
          trust?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          owner_id?: string;
          silent_limit_cents?: number | null;
          target_user_id?: string;
          transfer_count?: number;
          trust?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'counterparties_owner_id_fkey';
            columns: ['owner_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'counterparties_target_user_id_fkey';
            columns: ['target_user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      funding_sources: {
        Row: {
          created_at: string;
          iban_last4: string | null;
          id: string;
          mandate_status: string;
          stripe_customer_id: string | null;
          stripe_payment_method_id: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          iban_last4?: string | null;
          id?: string;
          mandate_status?: string;
          stripe_customer_id?: string | null;
          stripe_payment_method_id?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          iban_last4?: string | null;
          id?: string;
          mandate_status?: string;
          stripe_customer_id?: string | null;
          stripe_payment_method_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'funding_sources_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      idempotency_keys: {
        Row: {
          agent_id: string | null;
          created_at: string;
          key: string;
          request_hash: string | null;
          response: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          agent_id?: string | null;
          created_at?: string;
          key: string;
          request_hash?: string | null;
          response: NonNullable<Json>;
        };
        Update: {
          agent_id?: string | null;
          created_at?: string;
          key?: string;
          request_hash?: string | null;
          response?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: 'idempotency_keys_agent_id_fkey';
            columns: ['agent_id'];
            isOneToOne: false;
            referencedRelation: 'agents';
            referencedColumns: ['id'];
          },
        ];
      };
      ledger_entries: {
        Row: {
          agent_id: string | null;
          amount_cents: number;
          approval_id: string | null;
          counterparty_label: string;
          created_at: string;
          decision: string;
          id: string;
          kind: string;
          mandate_id: string | null;
          reason_codes: string[];
          request_text: string;
          risk_score: number | null;
          status: string;
          stripe_ref: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          agent_id?: string | null;
          amount_cents: number;
          approval_id?: string | null;
          counterparty_label?: string;
          created_at?: string;
          decision: string;
          id?: string;
          kind: string;
          mandate_id?: string | null;
          reason_codes?: string[];
          request_text?: string;
          risk_score?: number | null;
          status?: string;
          stripe_ref?: string | null;
          user_id: string;
        };
        Update: {
          agent_id?: string | null;
          amount_cents?: number;
          approval_id?: string | null;
          counterparty_label?: string;
          created_at?: string;
          decision?: string;
          id?: string;
          kind?: string;
          mandate_id?: string | null;
          reason_codes?: string[];
          request_text?: string;
          risk_score?: number | null;
          status?: string;
          stripe_ref?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'ledger_entries_agent_id_fkey';
            columns: ['agent_id'];
            isOneToOne: false;
            referencedRelation: 'agents';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ledger_entries_approval_id_fkey';
            columns: ['approval_id'];
            isOneToOne: false;
            referencedRelation: 'approvals';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ledger_entries_mandate_id_fkey';
            columns: ['mandate_id'];
            isOneToOne: false;
            referencedRelation: 'mandates';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ledger_entries_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      mandates: {
        Row: {
          agent_id: string;
          category: string | null;
          created_at: string;
          expires_at: string;
          id: string;
          intent_text: string;
          max_cents: number;
          merchant_id: string | null;
          single_use: boolean;
          status: string;
          stripe_token_id: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          agent_id: string;
          category?: string | null;
          created_at?: string;
          expires_at: string;
          id?: string;
          intent_text: string;
          max_cents: number;
          merchant_id?: string | null;
          single_use?: boolean;
          status?: string;
          stripe_token_id?: string | null;
          user_id: string;
        };
        Update: {
          agent_id?: string;
          category?: string | null;
          created_at?: string;
          expires_at?: string;
          id?: string;
          intent_text?: string;
          max_cents?: number;
          merchant_id?: string | null;
          single_use?: boolean;
          status?: string;
          stripe_token_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'mandates_agent_id_fkey';
            columns: ['agent_id'];
            isOneToOne: false;
            referencedRelation: 'agents';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'mandates_merchant_id_fkey';
            columns: ['merchant_id'];
            isOneToOne: false;
            referencedRelation: 'merchants';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'mandates_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      merchants: {
        Row: {
          category: string;
          created_at: string;
          id: string;
          is_demo: boolean;
          name: string;
          trust_score: number;
          verified: boolean;
        };
        ComputedFields: never;
        Insert: {
          category: string;
          created_at?: string;
          id?: string;
          is_demo?: boolean;
          name: string;
          trust_score?: number;
          verified?: boolean;
        };
        Update: {
          category?: string;
          created_at?: string;
          id?: string;
          is_demo?: boolean;
          name?: string;
          trust_score?: number;
          verified?: boolean;
        };
        Relationships: [];
      };
      offers: {
        Row: {
          active: boolean;
          created_at: string;
          description: string;
          id: string;
          intent_tags: string[];
          is_demo: boolean;
          items: NonNullable<Json>;
          merchant_id: string;
          price_cents: number;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          description?: string;
          id?: string;
          intent_tags?: string[];
          is_demo?: boolean;
          items?: NonNullable<Json>;
          merchant_id: string;
          price_cents: number;
          title: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          description?: string;
          id?: string;
          intent_tags?: string[];
          is_demo?: boolean;
          items?: NonNullable<Json>;
          merchant_id?: string;
          price_cents?: number;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'offers_merchant_id_fkey';
            columns: ['merchant_id'];
            isOneToOne: false;
            referencedRelation: 'merchants';
            referencedColumns: ['id'];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          display_name: string | null;
          handle: string;
          id: string;
          onboarded: boolean;
          risk_tier: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          display_name?: string | null;
          handle: string;
          id: string;
          onboarded?: boolean;
          risk_tier?: string;
        };
        Update: {
          created_at?: string;
          display_name?: string | null;
          handle?: string;
          id?: string;
          onboarded?: boolean;
          risk_tier?: string;
        };
        Relationships: [];
      };
      push_tokens: {
        Row: {
          created_at: string;
          id: string;
          platform: string;
          token: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          platform: string;
          token: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          platform?: string;
          token?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'push_tokens_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      risk_checks: {
        Row: {
          action: string;
          agent_id: string | null;
          amount_cents: number;
          approval_id: string | null;
          counterparty_user_id: string | null;
          created_at: string;
          currency: string;
          decision: string;
          id: string;
          is_probe: boolean;
          latency_ms: number | null;
          ledger_entry_id: string | null;
          merchant_id: string | null;
          model_version: string;
          reason_codes: string[];
          score: number;
          source: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          agent_id?: string | null;
          amount_cents: number;
          approval_id?: string | null;
          counterparty_user_id?: string | null;
          created_at?: string;
          currency?: string;
          decision: string;
          id?: string;
          is_probe?: boolean;
          latency_ms?: number | null;
          ledger_entry_id?: string | null;
          merchant_id?: string | null;
          model_version: string;
          reason_codes?: string[];
          score: number;
          source: string;
          user_id: string;
        };
        Update: {
          action?: string;
          agent_id?: string | null;
          amount_cents?: number;
          approval_id?: string | null;
          counterparty_user_id?: string | null;
          created_at?: string;
          currency?: string;
          decision?: string;
          id?: string;
          is_probe?: boolean;
          latency_ms?: number | null;
          ledger_entry_id?: string | null;
          merchant_id?: string | null;
          model_version?: string;
          reason_codes?: string[];
          score?: number;
          source?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'risk_checks_agent_id_fkey';
            columns: ['agent_id'];
            isOneToOne: false;
            referencedRelation: 'agents';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'risk_checks_approval_id_fkey';
            columns: ['approval_id'];
            isOneToOne: false;
            referencedRelation: 'approvals';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'risk_checks_counterparty_user_id_fkey';
            columns: ['counterparty_user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'risk_checks_ledger_entry_id_fkey';
            columns: ['ledger_entry_id'];
            isOneToOne: false;
            referencedRelation: 'ledger_entries';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'risk_checks_merchant_id_fkey';
            columns: ['merchant_id'];
            isOneToOne: false;
            referencedRelation: 'merchants';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'risk_checks_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      spend_limits: {
        Row: {
          created_at: string;
          daily_cap_cents: number;
          id: string;
          paused: boolean;
          risk_block: number;
          risk_one_tap: number;
          silent_cap_cents: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          daily_cap_cents?: number;
          id?: string;
          paused?: boolean;
          risk_block?: number;
          risk_one_tap?: number;
          silent_cap_cents?: number;
          user_id: string;
        };
        Update: {
          created_at?: string;
          daily_cap_cents?: number;
          id?: string;
          paused?: boolean;
          risk_block?: number;
          risk_one_tap?: number;
          silent_cap_cents?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'spend_limits_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      stripe_events: {
        Row: {
          id: string;
          processed_at: string | null;
          received_at: string;
          type: string;
        };
        ComputedFields: never;
        Insert: {
          id: string;
          processed_at?: string | null;
          received_at?: string;
          type: string;
        };
        Update: {
          id?: string;
          processed_at?: string | null;
          received_at?: string;
          type?: string;
        };
        Relationships: [];
      };
      topup_policies: {
        Row: {
          amount_cents: number;
          created_at: string;
          id: string;
          max_per_day: number;
          mode: string;
          threshold_cents: number;
          unsettled_cap_cents: number;
          user_id: string;
          weekday: number | null;
        };
        ComputedFields: never;
        Insert: {
          amount_cents?: number;
          created_at?: string;
          id?: string;
          max_per_day?: number;
          mode?: string;
          threshold_cents?: number;
          unsettled_cap_cents?: number;
          user_id: string;
          weekday?: number | null;
        };
        Update: {
          amount_cents?: number;
          created_at?: string;
          id?: string;
          max_per_day?: number;
          mode?: string;
          threshold_cents?: number;
          unsettled_cap_cents?: number;
          user_id?: string;
          weekday?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'topup_policies_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      wallets: {
        Row: {
          balance_cents: number;
          created_at: string;
          currency: string;
          id: string;
          pending_cents: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          balance_cents?: number;
          created_at?: string;
          currency?: string;
          id?: string;
          pending_cents?: number;
          user_id: string;
        };
        Update: {
          balance_cents?: number;
          created_at?: string;
          currency?: string;
          id?: string;
          pending_cents?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'wallets_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      agent_create_mandate: {
        Args: {
          p_agent: string;
          p_category: string;
          p_expires: string;
          p_intent: string;
          p_max: number;
          p_merchant: string;
          p_user: string;
        };
        Returns: string;
      };
      agent_record_blocked: {
        Args: {
          p_agent: string;
          p_amount: number;
          p_kind: string;
          p_label: string;
          p_mandate: string;
          p_reasons: string[];
          p_request: string;
          p_risk: number;
          p_user: string;
        };
        Returns: undefined;
      };
      daily_spent: { Args: { p_user: string }; Returns: number };
      kill_switch: { Args: { p_revoke_keys?: boolean; p_user: string }; Returns: undefined };
      record_risk_check: {
        Args: {
          p_action: string;
          p_agent: string;
          p_amount: number;
          p_approval: string;
          p_counterparty: string;
          p_decision: string;
          p_is_probe: boolean;
          p_latency_ms: number;
          p_ledger_entry: string;
          p_merchant: string;
          p_model_version: string;
          p_reasons: string[];
          p_score: number;
          p_source: string;
          p_user: string;
        };
        Returns: string;
      };
      revoke_agent: { Args: { p_agent: string; p_owner: string }; Returns: undefined };
      wallet_purchase: {
        Args: {
          p_agent: string;
          p_amount: number;
          p_decision: string;
          p_idem: string;
          p_mandate: string;
          p_offer: string;
          p_reasons: string[];
          p_request_hash?: string;
          p_risk: number;
          p_stripe_ref: string;
          p_user: string;
        };
        Returns: string;
      };
      wallet_topup_attach_ref: {
        Args: { p_ledger: string; p_stripe_ref: string };
        Returns: undefined;
      };
      wallet_topup_cancel: { Args: { p_ledger: string }; Returns: undefined };
      wallet_topup_pending: {
        Args: { p_amount: number; p_stripe_ref: string; p_user: string };
        Returns: string;
      };
      wallet_topup_reserve: {
        Args: {
          p_amount: number;
          p_day_start: string;
          p_max_per_day: number;
          p_unsettled_cap: number;
          p_user: string;
        };
        Returns: string;
      };
      wallet_topup_settle: {
        Args: { p_stripe_ref: string; p_success: boolean };
        Returns: undefined;
      };
      wallet_transfer: {
        Args: {
          p_agent: string;
          p_amount: number;
          p_decision: string;
          p_from_user: string;
          p_idem: string;
          p_reasons: string[];
          p_request: string;
          p_request_hash?: string;
          p_risk: number;
          p_to_user: string;
        };
        Returns: string;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const;
