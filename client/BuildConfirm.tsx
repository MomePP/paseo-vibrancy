import { useState } from "react";
import type { ReactNode } from "react";
import { Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { Modal } from "@getpaseo/plugin/client/ui";

import type { BuildRequest } from "./build-state.ts";
import Button from "./Button.tsx";

/** Every build that restarts Paseo asks first: `ask` opens the dialog, `dialog` is mounted once beside the buttons. */
export function useBuildConfirm(
  theme: PluginTheme,
  run: (request: BuildRequest) => void,
): { ask(request: BuildRequest): void; dialog: ReactNode } {
  const [request, setRequest] = useState<BuildRequest | null>(null);
  const [open, setOpen] = useState(false);

  const dialog = (
    <Modal title={request?.title ?? ""} open={open} onOpenChange={setOpen}>
      <Modal.Content>
        <Text style={{ color: theme.colors.foreground }}>
          Paseo restarts when the build finishes. That interrupts running agents and closes terminal sessions.
        </Text>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
          <Button theme={theme} label="Cancel" variant="outline" onPress={() => setOpen(false)} />
          <Button
            theme={theme}
            label={request?.actionLabel ?? ""}
            variant="primary"
            onPress={() => {
              setOpen(false);
              if (request) {
                run(request);
              }
            }}
          />
        </View>
      </Modal.Content>
    </Modal>
  );

  return {
    ask(next) {
      setRequest(next);
      setOpen(true);
    },
    dialog,
  };
}
