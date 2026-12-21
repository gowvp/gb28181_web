import { useQuery } from "@tanstack/react-query";
import { AutoComplete, Input } from "antd";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import i18n from "~/i18n/config";
import { getReceiveAddresses } from "~/service/api/media/media";

export function receiveAddressRules(requiredMessage: string) {
  return [
    { required: true, whitespace: true, message: requiredMessage },
    {
      validator: (_: unknown, value?: string) => {
        const host = value?.trim().replace(/\.$/, "");
        if (!host)
          return value?.trim()
            ? Promise.reject(new Error(requiredMessage))
            : Promise.resolve();
        const labels = host.split(".");
        const numeric = /^[0-9.]+$/.test(host);
        const valid = numeric
          ? !value?.trim().endsWith(".") &&
            labels.length === 4 &&
            labels.every(
              (part) => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255,
            ) &&
            !/^(0\.|127\.|169\.254\.|22[4-9]\.|23\d\.|255\.255\.255\.255$)/.test(
              host,
            )
          : host.length <= 253 &&
            !/(^|\.)localhost$/i.test(host) &&
            labels.every((part) =>
              /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part),
            );
        return valid
          ? Promise.resolve()
          : Promise.reject(new Error(i18n.t("receive_address_invalid")));
      },
    },
  ];
}

export default function ReceiveAddressInput({
  initialization = false,
  lanIPs = [],
  value,
  onChange,
  placeholder,
  ...props
}: {
  initialization?: boolean;
  lanIPs?: string[];
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  id?: string;
}) {
  const { t } = useTranslation("common");
  const [requested, setRequested] = useState(false);
  const { data, isFetching } = useQuery({
    queryKey: ["receiveAddresses", initialization],
    queryFn: () => getReceiveAddresses(initialization),
    enabled: requested,
    retry: false,
    staleTime: 30_000,
  });

  const lan = new Set(data?.lan_ips ?? lanIPs);
  const options: { value: string; label: string; disabled?: boolean }[] =
    Array.from(lan, (ip) => ({
      value: ip,
      label: `${ip} · ${t("receive_address_lan")}`,
    }));
  const publicIP = data?.public_ip;
  if (publicIP && !lan.has(publicIP)) {
    options.push({ value: publicIP, label: `${publicIP} · ${t("receive_address_public")}` });
  }

  return (
    <AutoComplete
      {...props}
      className="!w-full font-mono"
      value={value ?? ""}
      onChange={onChange}
      onOpenChange={(open) => {
        if (open) setRequested(true);
      }}
      placeholder={placeholder ?? t("input_gb_address")}
      filterOption={false}
      options={
        options.length
          ? options
          : [
              {
                value: "__no_receive_address__",
                label: isFetching
                  ? t("receive_address_loading")
                  : t("receive_address_empty"),
                disabled: true,
              },
            ]
      }
    >
      <Input
        autoComplete="off"
        maxLength={253}
        suffix={<ChevronDown aria-hidden className="h-4 w-4 text-slate-400" />}
      />
    </AutoComplete>
  );
}
