import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export function useUserEmail() {
  const [email, setEmail] = useState("");
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? ""));
  }, []);
  return email;
}
