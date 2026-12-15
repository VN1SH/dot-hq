# Optional custom domain · 可选自有域名

[简体中文](#简体中文) · [English](#english)

## 简体中文

**建议先在默认 Sites 地址完成私人部署。** 自有域名只是可能的额外访问入口，不是单独的认证方式，也不意味着要公开站点。需要拥有该域名并可管理 DNS，且当前账号或工作区的设置中能看到“添加域名”。某些工作区可能不提供此功能。未对自有域实测；若某项安全检查无法完成，请继续只使用默认地址。

1. 先用空白私人站点验证。选择“仅自己”，检查实际访问名单没有其他账号、待处理邀请、群组或外部访客，并留意工作区管理员权限。如果工作区不能满足你的隐私要求，停止。由站主先在原地址发布 Site MCP，安装自己的插件，用只读 `hq_status` 确认连接。记录原始地址和拟修改主机名现有的 DNS 值，以便恢复；不要把这些数据提交到 Git。
2. 在站点设置添加自己的主机名，例如未使用的专用子域 `hq.example.com`。只填写主机名，不填路径。用 Sites 针对该主机名给出的**实际** DNS 记录：子域使用平台指定的 CNAME，根域只在平台明确要求时使用其给出的全部 A 记录，另行逐项设置验证记录。示例不是目标值。不要删除现有网站、邮件或其他服务所需的记录，不将原站 URL 猜作 CNAME，也不加第三方代理或共享缓存。
3. 等待 DNS 生效，回到 Sites 刷新域名状态。核对解析结果、域名状态为 active、TLS 证书覆盖准确主机名，并检查 HTTPS 没有警告。DNS/TLS 就绪只证明域名可用，不证明鉴权正确。公开 DNS 和证书信息可能显示主机名，不要用个人信息命名。
4. 在新旧入口分别执行下表。使用顶层浏览器导航完成官方登录；回跳到受信任站点，页面访问相对路径 `/api/state`。不要自行实现回调、跨域复制 Cookie、改写身份头、把服务令牌写进前端或用公开反向代理。不得以“能登录”替代所有者授权。MCP 继续使用平台为原站生成的连接，不把插件地址手工替换成自己的域名。

| 验收 | 预期 |
| --- | --- |
| 无登录的独立窗口 | 页面可转官方登录，不能看到任务。直接请求状态必须被 401/403 拒绝；如平台仅给出登录跳转，必须进一步确认没有返回数据，未核实前不启用。 |
| 不在名单中的账号 | 不得读取页面、任务、文件或工具结果，不能写入。不要新增协作者做测试。 |
| 本人账号 | 经过平台登录后看到自己的空白看板；同源状态可读，退出后重新访问会被拒绝，不能使用共享缓存。 |
| MCP | 匿名和未经授权的调用不能读写；用原插件执行 `hq_status`。下次确有授权任务时再核对追加记录能从两个入口看见。不要在生产库造测试任务。 |

若有任一检查失败、无法验证回调、状态显示不同或出现权限异常，**停止使用新域名**。若发现意外暴露，立即限制访问；按平台流程解除自定义绑定并恢复或清理仅为这次设置添加的 DNS，避免遗留悬空记录。重新检查原域的访问范围、TLS、状态接口与原插件连接。不要降低原站权限、公开数据库或复制旧站绑定。

**其他托管不是现成功能。** 该 Worker 依赖 Sites 网关的可信身份，原样上传到独立 Workers 或把域名指向公开 Worker 并不安全。另建版本至少需要独立数据库、同源前后端、所有路由的默认拒绝策略，以及服务器校验签名、签发者、受众和时效后按不可变用户标识仅授权站主。限制备用来源，拒绝客户端身份头；Cookie 应仅限安全主机，并保护写入免受跨站请求。工具客户端还需独立、受支持的认证/授权与最小读写范围。未实现这些条件前，不提供自托管安装命令。

## English

**Start with a private deployment on the original Sites URL.** A custom hostname is an optional browser entry point, not an authentication method. You need control of its DNS and the **Add domain** control in your account or workspace. This project has not tested sign-in or plugin behavior on custom hostnames. If you cannot complete the checks below, stay on the original URL.

1. Start with an empty Site. Choose **Just me**. Inspect its access list, groups, pending invitations and external grants; account for workspace admin access. Stop if the workspace cannot meet your privacy requirements. As owner, publish MCP on the original Site and install its generated plugin first. Check `hq_status` read-only. Record your original URL and the hostname’s previous DNS settings privately for rollback.
2. Use a dedicated unused hostname such as `hq.example.com`. In Site settings, enter the hostname only. Copy the exact DNS records from Sites: its returned CNAME for a subdomain, or all of the returned A targets for an apex when instructed, plus every separate validation record. Do not guess a CNAME, delete unrelated records, or add a public proxy or shared cache.
3. Wait for DNS propagation. Refresh the domain in Sites. Verify DNS answers, active status and a valid HTTPS certificate for that exact hostname. DNS and TLS are not authorization. Hostnames may be visible through public DNS and certificate logs, so avoid personal identifiers.
4. Test both entry points. Use the platform’s top-level sign-in navigation and official callback. Use relative, same-origin `/api/state` requests. Never copy cookies across origins, override identity headers, embed service credentials in the frontend, or replace the generated plugin connection with a custom MCP URL.

| Check | Expected |
| --- | --- |
| Signed out | A sign-in screen is acceptable on the page. No task data. Expect HTTP 401 or 403 on a direct state request. If redirected to sign-in, verify no payload leaked before enabling the hostname. |
| Account outside the allowlist | No access to the dashboard, files, data, or read/write tools. Do not invite extra users just to test. |
| Owner | Official login returns to a trusted site and reads the owner’s empty dashboard over the same origin. Signing out revokes access. No shared cache. |
| MCP | Unauthorized calls cannot read or write. Verify the original plugin with `hq_status`. Cross-check both views on the next authorized real report, without seeding a live database. |

If any check fails, is unavailable, or the two views diverge, stop using the custom hostname. Immediately limit access if necessary. Remove the custom binding and undo just the DNS changes you made without leaving a dangling record. Re-check the original site’s audience, TLS, state endpoint and plugin. Never make the Site public as a workaround.

**Independent hosting is not implemented.** This Worker trusts the Sites gateway. Do not publish it unchanged behind a public Worker URL. A separate implementation would require an isolated database per installation; default-deny, same-origin routes; server-side verification of signatures, issuer, audience, validity and an immutable owner subject; protection against alternate origins and spoofed identity headers; host-only secure cookies and CSRF defenses. Tool clients would still need their own supported authentication and scoped authorization. A browser login alone is insufficient.

### Official references · 官方资料

- [Sites: privacy, sign-in and custom domains](https://help.openai.com/en/articles/20001339-creating-and-using-chatgpt-sites)
- [Manage a Site](https://learn.chatgpt.com/docs/sites/managing-a-site)
- [Hosting a plugin with ChatGPT Sites](https://help.openai.com/en/articles/20001547-hosting-a-plugin-with-chatgpt-sites)
