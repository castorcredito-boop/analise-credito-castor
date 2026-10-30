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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      checklist: {
        Row: {
          cobrado_em: string | null
          id: string
          item: string
          obrigatorio: boolean
          ordem: number
          pedido_id: string
          recebido: boolean
          recebido_em: string | null
          status: string
          updated_at: string | null
          validado: boolean
          validado_em: string | null
        }
        Insert: {
          cobrado_em?: string | null
          id?: string
          item: string
          obrigatorio?: boolean
          ordem?: number
          pedido_id: string
          recebido?: boolean
          recebido_em?: string | null
          status?: string
          updated_at?: string | null
          validado?: boolean
          validado_em?: string | null
        }
        Update: {
          cobrado_em?: string | null
          id?: string
          item?: string
          obrigatorio?: boolean
          ordem?: number
          pedido_id?: string
          recebido?: boolean
          recebido_em?: string | null
          status?: string
          updated_at?: string | null
          validado?: boolean
          validado_em?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "checklist_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
        ]
      }
      emails_log: {
        Row: {
          destinatario: string
          enviado_em: string | null
          id: string
          pedido_id: string
          status_envio: string
          tipo_email: string
        }
        Insert: {
          destinatario: string
          enviado_em?: string | null
          id?: string
          pedido_id: string
          status_envio?: string
          tipo_email: string
        }
        Update: {
          destinatario?: string
          enviado_em?: string | null
          id?: string
          pedido_id?: string
          status_envio?: string
          tipo_email?: string
        }
        Relationships: [
          {
            foreignKeyName: "emails_log_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
        ]
      }
      historico_status: {
        Row: {
          alterado_em: string | null
          alterado_por: string
          id: string
          pedido_id: string
          status_anterior: string
          status_novo: string
        }
        Insert: {
          alterado_em?: string | null
          alterado_por: string
          id?: string
          pedido_id: string
          status_anterior: string
          status_novo: string
        }
        Update: {
          alterado_em?: string | null
          alterado_por?: string
          id?: string
          pedido_id?: string
          status_anterior?: string
          status_novo?: string
        }
        Relationships: [
          {
            foreignKeyName: "historico_status_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
        ]
      }
      pedidos: {
        Row: {
          cidade: string
          cnpj: string | null
          codigo_cliente: string | null
          created_at: string | null
          data_entrada_setor: string
          empresa: string
          estado: string
          historico_contraproposta: string | null
          id: string
          motivo_recusa: string | null
          numero_pedido: string
          observacao: string | null
          prazo_dias: number
          prioridade: string
          razao_social: string | null
          responsavel: string
          status_pipeline: string
          status_desde: string
          tipo: string
          updated_at: string | null
          valor: number
          vendedor_id: string
        }
        Insert: {
          cidade: string
          cnpj?: string | null
          codigo_cliente?: string | null
          created_at?: string | null
          data_entrada_setor?: string
          empresa: string
          estado: string
          historico_contraproposta?: string | null
          id?: string
          motivo_recusa?: string | null
          numero_pedido: string
          observacao?: string | null
          prazo_dias?: number
          prioridade?: string
          razao_social?: string | null
          responsavel: string
          status_pipeline?: string
          status_desde?: string
          tipo: string
          updated_at?: string | null
          valor: number
          vendedor_id: string
        }
        Update: {
          cidade?: string
          cnpj?: string | null
          codigo_cliente?: string | null
          created_at?: string | null
          data_entrada_setor?: string
          empresa?: string
          estado?: string
          historico_contraproposta?: string | null
          id?: string
          motivo_recusa?: string | null
          numero_pedido?: string
          observacao?: string | null
          prazo_dias?: number
          prioridade?: string
          razao_social?: string | null
          responsavel?: string
          status_pipeline?: string
          status_desde?: string
          tipo?: string
          updated_at?: string | null
          valor?: number
          vendedor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pedidos_vendedor_id_fkey"
            columns: ["vendedor_id"]
            isOneToOne: false
            referencedRelation: "vendedores"
            referencedColumns: ["id"]
          },
        ]
      }
      vendedores: {
        Row: {
          created_at: string | null
          email: string
          id: string
          nome: string
          nome_completo: string | null
        }
        Insert: {
          created_at?: string | null
          email: string
          id?: string
          nome: string
          nome_completo?: string | null
        }
        Update: {
          created_at?: string | null
          email?: string
          id?: string
          nome?: string
          nome_completo?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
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
