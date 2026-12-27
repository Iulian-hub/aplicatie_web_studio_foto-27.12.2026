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
      album_feedback: {
        Row: {
          album_id: string
          client_id: string
          created_at: string
          event_id: string
          id: string
          message: string
          rating: number
          status: string
          updated_at: string
        }
        Insert: {
          album_id: string
          client_id: string
          created_at?: string
          event_id: string
          id?: string
          message?: string
          rating: number
          status?: string
          updated_at?: string
        }
        Update: {
          album_id?: string
          client_id?: string
          created_at?: string
          event_id?: string
          id?: string
          message?: string
          rating?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "album_feedback_album_id_fkey"
            columns: ["album_id"]
            isOneToOne: false
            referencedRelation: "albums"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "album_feedback_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "album_feedback_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      albums: {
        Row: {
          allow_downloads: boolean
          cover_image: string | null
          created_at: string
          description: string | null
          event_id: string
          id: string
          password_hash: string | null
          access_code_enabled: boolean
          access_code_hash: string | null
          physical_album_enabled: boolean
          selection_enabled: boolean
          selection_limit: number | null
          slug: string
          sort_order: number
          status: string
          title: string
          watermark_enabled: boolean
          watermark_opacity: number
          watermark_position: string
          watermark_text: string
        }
        Insert: {
          allow_downloads?: boolean
          cover_image?: string | null
          created_at?: string
          description?: string | null
          event_id: string
          id?: string
          password_hash?: string | null
          access_code_enabled?: boolean
          access_code_hash?: string | null
          physical_album_enabled?: boolean
          selection_enabled?: boolean
          selection_limit?: number | null
          slug: string
          sort_order?: number
          status?: string
          title: string
          watermark_enabled?: boolean
          watermark_opacity?: number
          watermark_position?: string
          watermark_text?: string
        }
        Update: {
          allow_downloads?: boolean
          access_code_enabled?: boolean
          access_code_hash?: string | null
          physical_album_enabled?: boolean
          cover_image?: string | null
          created_at?: string
          description?: string | null
          event_id?: string
          id?: string
          password_hash?: string | null
          selection_enabled?: boolean
          selection_limit?: number | null
          slug?: string
          sort_order?: number
          status?: string
          title?: string
          watermark_enabled?: boolean
          watermark_opacity?: number
          watermark_position?: string
          watermark_text?: string
        }
        Relationships: [
          {
            foreignKeyName: "albums_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      client_activity: {
        Row: {
          action: string
          album_id: string | null
          client_id: string
          created_at: string
          event_id: string | null
          id: string
          media_id: string | null
          metadata: Json
        }
        Insert: {
          action: string
          album_id?: string | null
          client_id: string
          created_at?: string
          event_id?: string | null
          id?: string
          media_id?: string | null
          metadata?: Json
        }
        Update: {
          action?: string
          album_id?: string | null
          client_id?: string
          created_at?: string
          event_id?: string | null
          id?: string
          media_id?: string | null
          metadata?: Json
        }
        Relationships: [
          {
            foreignKeyName: "client_activity_album_id_fkey"
            columns: ["album_id"]
            isOneToOne: false
            referencedRelation: "albums"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_activity_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_activity_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_activity_media_id_fkey"
            columns: ["media_id"]
            isOneToOne: false
            referencedRelation: "media"
            referencedColumns: ["id"]
          },
        ]
      }
      client_upload_reservations: {
        Row: {
          bytes: number
          client_id: string
          created_at: string
          expires_at: string
          id: string
          photos: number
        }
        Insert: {
          bytes: number
          client_id: string
          created_at?: string
          expires_at?: string
          id?: string
          photos?: number
        }
        Update: {
          bytes?: number
          client_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          photos?: number
        }
        Relationships: [
          {
            foreignKeyName: "client_upload_reservations_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_usage: {
        Row: {
          client_id: string
          download_bytes: number
          download_count: number
          last_activity_at: string | null
          photo_count: number
          request_count: number
          signed_url_count: number
          storage_bytes: number
          updated_at: string
        }
        Insert: {
          client_id: string
          download_bytes?: number
          download_count?: number
          last_activity_at?: string | null
          photo_count?: number
          request_count?: number
          signed_url_count?: number
          storage_bytes?: number
          updated_at?: string
        }
        Update: {
          client_id?: string
          download_bytes?: number
          download_count?: number
          last_activity_at?: string | null
          photo_count?: number
          request_count?: number
          signed_url_count?: number
          storage_bytes?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_usage_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          created_at: string
          download_limit_bytes: number
          email: string
          event_type: string | null
          gallery_alias: string | null
          gallery_theme: string
          id: string
          name: string
          phone: string | null
          photo_limit: number
          storage_limit_bytes: number
          token_hash: string
        }
        Insert: {
          created_at?: string
          download_limit_bytes?: number
          email: string
          event_type?: string | null
          gallery_alias?: string | null
          gallery_theme?: string
          id?: string
          name: string
          phone?: string | null
          photo_limit?: number
          storage_limit_bytes?: number
          token_hash: string
        }
        Update: {
          created_at?: string
          download_limit_bytes?: number
          email?: string
          event_type?: string | null
          gallery_alias?: string | null
          gallery_theme?: string
          id?: string
          name?: string
          phone?: string | null
          photo_limit?: number
          storage_limit_bytes?: number
          token_hash?: string
        }
        Relationships: []
      }
      events: {
        Row: {
          client_id: string
          cover_image: string | null
          created_at: string
          description: string | null
          event_date: string | null
          id: string
          photographer_name: string | null
          slug: string
          title: string
        }
        Insert: {
          client_id: string
          cover_image?: string | null
          created_at?: string
          description?: string | null
          event_date?: string | null
          id?: string
          photographer_name?: string | null
          slug: string
          title: string
        }
        Update: {
          client_id?: string
          cover_image?: string | null
          created_at?: string
          description?: string | null
          event_date?: string | null
          id?: string
          photographer_name?: string | null
          slug?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      favorites: {
        Row: {
          client_id: string
          created_at: string
          id: string
          media_id: string
        }
        Insert: {
          client_id: string
          created_at?: string
          id?: string
          media_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          id?: string
          media_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "favorites_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "favorites_media_id_fkey"
            columns: ["media_id"]
            isOneToOne: false
            referencedRelation: "media"
            referencedColumns: ["id"]
          },
        ]
      }
      media: {
        Row: {
          album_id: string
          created_at: string
          duration: number | null
          filename: string
          height: number | null
          id: string
          original_file_path: string
          original_size_bytes: number
          preview_file_path: string
          preview_size_bytes: number
          sort_order: number
          thumbnail_file_path: string
          thumbnail_size_bytes: number
          type: Database["public"]["Enums"]["media_type"]
          width: number | null
        }
        Insert: {
          album_id: string
          created_at?: string
          duration?: number | null
          filename: string
          height?: number | null
          id?: string
          original_file_path: string
          original_size_bytes?: number
          preview_file_path: string
          preview_size_bytes?: number
          sort_order?: number
          thumbnail_file_path: string
          thumbnail_size_bytes?: number
          type?: Database["public"]["Enums"]["media_type"]
          width?: number | null
        }
        Update: {
          album_id?: string
          created_at?: string
          duration?: number | null
          filename?: string
          height?: number | null
          id?: string
          original_file_path?: string
          original_size_bytes?: number
          preview_file_path?: string
          preview_size_bytes?: number
          sort_order?: number
          thumbnail_file_path?: string
          thumbnail_size_bytes?: number
          type?: Database["public"]["Enums"]["media_type"]
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "media_album_id_fkey"
            columns: ["album_id"]
            isOneToOne: false
            referencedRelation: "albums"
            referencedColumns: ["id"]
          },
        ]
      }
      studio_branding: {
        Row: {
          id: number
          logo_path: string | null
          studio_name: string
          updated_at: string
        }
        Insert: {
          id?: number
          logo_path?: string | null
          studio_name?: string
          updated_at?: string
        }
        Update: {
          id?: number
          logo_path?: string | null
          studio_name?: string
          updated_at?: string
        }
        Relationships: []
      }
      studio_packages: {
        Row: {
          active: boolean
          category: string
          created_at: string
          currency: string
          delivery_days: number
          description: string
          duration_hours: number
          estimated_cost: number
          id: string
          included_photos: number
          items: Json
          name: string
          notes: string
          price: number
          revision_rounds: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          category?: string
          created_at?: string
          currency?: string
          delivery_days?: number
          description?: string
          duration_hours?: number
          estimated_cost?: number
          id?: string
          included_photos?: number
          items?: Json
          name: string
          notes?: string
          price?: number
          revision_rounds?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          category?: string
          created_at?: string
          currency?: string
          delivery_days?: number
          description?: string
          duration_hours?: number
          estimated_cost?: number
          id?: string
          included_photos?: number
          items?: Json
          name?: string
          notes?: string
          price?: number
          revision_rounds?: number
          updated_at?: string
        }
        Relationships: []
      }
      promo_codes: {
        Row: {
          active: boolean
          code: string
          created_at: string
          currency: string
          discount_type: string
          discount_value: number
          expires_at: string | null
          id: string
          max_uses: number | null
          starts_at: string | null
          updated_at: string
          usage_count: number
        }
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          currency?: string
          discount_type: string
          discount_value: number
          expires_at?: string | null
          id?: string
          max_uses?: number | null
          starts_at?: string | null
          updated_at?: string
          usage_count?: number
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          currency?: string
          discount_type?: string
          discount_value?: number
          expires_at?: string | null
          id?: string
          max_uses?: number | null
          starts_at?: string | null
          updated_at?: string
          usage_count?: number
        }
        Relationships: []
      }
      studio_quote_payments: {
        Row: {
          amount: number
          created_at: string
          id: string
          method: string
          notes: string
          payment_date: string
          quote_id: string
          reference: string
        }
        Insert: {
          amount: number
          created_at?: string
          id?: string
          method?: string
          notes?: string
          payment_date?: string
          quote_id: string
          reference?: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          method?: string
          notes?: string
          payment_date?: string
          quote_id?: string
          reference?: string
        }
        Relationships: [
          {
            foreignKeyName: "studio_quote_payments_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "studio_quotes"
            referencedColumns: ["id"]
          },
        ]
      }
      studio_quotes: {
        Row: {
          accepted_at: string | null
          client_id: string | null
          created_at: string
          currency: string
          deposit_amount: number
          discount_type: string
          discount_value: number
          event_id: string | null
          id: string
          items: Json
          notes: string
          package_id: string | null
          package_name_snapshot: string | null
          paid_amount: number
          payment_status: string
          public_token_created_at: string | null
          public_token_hash: string | null
          quote_number: number
          rejected_at: string | null
          sent_at: string | null
          status: string
          subtotal: number
          title: string
          total: number
          updated_at: string
          valid_until: string | null
          vat_amount: number
          vat_enabled: boolean
          vat_rate: number
        }
        Insert: {
          accepted_at?: string | null
          client_id?: string | null
          created_at?: string
          currency?: string
          deposit_amount?: number
          discount_type?: string
          discount_value?: number
          event_id?: string | null
          id?: string
          items?: Json
          notes?: string
          package_id?: string | null
          package_name_snapshot?: string | null
          paid_amount?: number
          payment_status?: string
          public_token_created_at?: string | null
          public_token_hash?: string | null
          quote_number?: number
          rejected_at?: string | null
          sent_at?: string | null
          status?: string
          subtotal?: number
          title: string
          total?: number
          updated_at?: string
          valid_until?: string | null
          vat_amount?: number
          vat_enabled?: boolean
          vat_rate?: number
        }
        Update: {
          accepted_at?: string | null
          client_id?: string | null
          created_at?: string
          currency?: string
          deposit_amount?: number
          discount_type?: string
          discount_value?: number
          event_id?: string | null
          id?: string
          items?: Json
          notes?: string
          package_id?: string | null
          package_name_snapshot?: string | null
          paid_amount?: number
          payment_status?: string
          public_token_created_at?: string | null
          public_token_hash?: string | null
          quote_number?: number
          rejected_at?: string | null
          sent_at?: string | null
          status?: string
          subtotal?: number
          title?: string
          total?: number
          updated_at?: string
          valid_until?: string | null
          vat_amount?: number
          vat_enabled?: boolean
          vat_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "studio_quotes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "studio_quotes_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "studio_quotes_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "studio_packages"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      debug_erase_media_storage: { Args: never; Returns: number }
      ensure_client_usage: { Args: { p_client_id: string }; Returns: undefined }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      record_album_feedback: {
        Args: {
          p_album_id: string
          p_client_id: string
          p_event_id: string
          p_message: string
          p_rating: number
        }
        Returns: {
          album_id: string
          client_id: string
          created_at: string
          event_id: string
          id: string
          message: string
          rating: number
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "album_feedback"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      record_client_activity: {
        Args: {
          p_client_id: string
          p_requests?: number
          p_signed_urls?: number
        }
        Returns: undefined
      }
      record_client_activity_event: {
        Args: {
          p_action: string
          p_album_id?: string
          p_client_id: string
          p_event_id?: string
          p_media_id?: string
          p_metadata?: Json
        }
        Returns: undefined
      }
      record_client_download: {
        Args: { p_bytes: number; p_client_id: string; p_downloads?: number }
        Returns: undefined
      }
      release_client_upload_reservation: {
        Args: { p_reservation_id: string }
        Returns: undefined
      }
      reserve_client_upload: {
        Args: { p_bytes: number; p_client_id: string; p_photos?: number }
        Returns: string
      }
    }
    Enums: {
      app_role: "admin" | "partner"
      media_type: "photo" | "video"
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
      app_role: ["admin", "partner"],
      media_type: ["photo", "video"],
    },
  },
} as const
