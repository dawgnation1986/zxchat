<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Admin\Concerns\AdminOps;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * ZXChat IM 控制台（新 UI 重做）：IM 配置中心 / 群聊管理 / 转账·红包·礼物流水 / 朋友圈 / 文件 / 通话 / 概览
 * 复用 Laravel 底座（admin.auth 登录态、AdminOps 操作日志），面板界面全部新写（resources/views/admin/im + public/assets/im-admin.css）。
 * 写操作优先走 im-server 内部接口（实时 WS 广播），不可达时回退直连数据库。
 */
class ImController extends Controller
{
    use AdminOps;

    /** 与 im-server ConfigCenterService 默认值保持一致（im_config 缺键时展示/校验用） */
    const DEFAULTS = [
        'im.feature.chat' => '1', 'im.feature.dm' => '1', 'im.feature.group' => '1', 'im.feature.public_room' => '1',
        'im.feature.file_assistant' => '1', 'im.feature.transfer' => '1', 'im.feature.moments' => '1',
        'im.feature.redpacket' => '1', 'im.feature.gift' => '1', 'im.feature.call' => '1',
        'im.file.ttl_days' => '3', 'im.file.ttl_days_assistant' => '', 'im.file.ttl_days_group' => '', 'im.file.ttl_days_dm' => '',
        'im.file.max_mb' => '20', 'im.file.expire_grace_hours' => '24', 'im.file.allowed_ext' => '',
        'im.group.max_members' => '200', 'im.group.file_quota_mb' => '20', 'im.group.default_join_mode' => '0',
        'im.message.recall_seconds' => '120', 'im.message.read_receipt' => '1', 'im.message.max_length' => '1000',
        'im.transfer.expire_hours' => '24', 'im.transfer.min' => '0.01', 'im.transfer.max' => '20000', 'im.transfer.fee_rate' => '0', 'im.transfer.note_max' => '60',
        'im.moment.default_visibility' => 'friends', 'im.moment.max_images' => '9', 'im.moment.review' => '0',
        'im.call.timeout_seconds' => '60', 'im.call.max_minutes' => '60', 'im.call.group_enabled' => '1',
        'im.call.livekit_url' => '', 'im.call.livekit_key' => '', 'im.call.livekit_secret' => '',
        'im.public_room.name' => '公共群聊', 'im.public_room.notice' => '',
    ];

    /** 配置项目录：分组 => [标题, 说明, items => key => [label, type, hint, rule]] */
    public static function catalog(): array
    {
        return [
            'feature' => [
                'title' => '功能开关',
                'desc' => '关闭后对应模块的接口直接 403、客户端入口置灰（即时生效，最长 10 秒缓存）',
                'items' => [
                    'im.feature.chat' => ['聊天总开关', 'bool', '关闭后所有消息发送被拒'],
                    'im.feature.dm' => ['单聊', 'bool', ''],
                    'im.feature.group' => ['群聊', 'bool', ''],
                    'im.feature.public_room' => ['公共群', 'bool', ''],
                    'im.feature.file_assistant' => ['文件传输助手', 'bool', ''],
                    'im.feature.transfer' => ['转账', 'bool', ''],
                    'im.feature.moments' => ['朋友圈', 'bool', ''],
                    'im.feature.redpacket' => ['红包', 'bool', ''],
                    'im.feature.gift' => ['礼物', 'bool', ''],
                    'im.feature.call' => ['音视频通话', 'bool', ''],
                ],
            ],
            'file' => [
                'title' => '文件与有效期',
                'desc' => '文件传输助手 / 群文件 / 私聊文件 / 朋友圈图片统一策略；TTL 对新上传生效，不回溯旧文件',
                'items' => [
                    'im.file.ttl_days' => ['全局保留天数', 'int:0-365', '0 = 永久；默认 3 天'],
                    'im.file.ttl_days_assistant' => ['文件助手覆盖天数', 'string', '留空跟随全局'],
                    'im.file.ttl_days_group' => ['群文件覆盖天数', 'string', '留空跟随全局'],
                    'im.file.ttl_days_dm' => ['私聊文件覆盖天数', 'string', '留空跟随全局'],
                    'im.file.max_mb' => ['单文件上限 (MB)', 'int:1-500', ''],
                    'im.file.expire_grace_hours' => ['过期后物理删除宽限 (小时)', 'int:0-720', '过期后先标记，过了宽限期再删磁盘文件'],
                    'im.file.allowed_ext' => ['扩展名白名单', 'string', '逗号分隔，留空用内置列表'],
                ],
            ],
            'group' => [
                'title' => '群聊默认值',
                'desc' => '新建群 / 群附件额度 / 人数上限',
                'items' => [
                    'im.group.max_members' => ['群最大成员数', 'int:2-2000', ''],
                    'im.group.file_quota_mb' => ['群附件额度 (MB)', 'int:1-200', '单群可在群聊管理里单独下调'],
                    'im.group.default_join_mode' => ['默认入群方式', 'enum:0,1,2', '0 自由加入 / 1 需审批 / 2 仅邀请'],
                ],
            ],
            'message' => [
                'title' => '消息与单聊',
                'desc' => '',
                'items' => [
                    'im.message.recall_seconds' => ['撤回时限 (秒)', 'int:0-86400', '0 = 关闭撤回'],
                    'im.message.read_receipt' => ['已读回执', 'bool', '关闭后不再推送 im:read'],
                    'im.message.max_length' => ['单条消息字数上限', 'int:1-1000', ''],
                ],
            ],
            'transfer' => [
                'title' => '转账',
                'desc' => '仅站内余额（users.balance），金额精确到分',
                'items' => [
                    'im.transfer.expire_hours' => ['未收款超时退回 (小时)', 'int:1-168', '超时自动退回付款方'],
                    'im.transfer.min' => ['单笔最小金额 (元)', 'string', ''],
                    'im.transfer.max' => ['单笔最大金额 (元)', 'string', ''],
                    'im.transfer.fee_rate' => ['手续费率', 'string', '0.01 = 1%，默认 0'],
                    'im.transfer.note_max' => ['留言字数上限', 'int:0-120', ''],
                ],
            ],
            'moment' => [
                'title' => '朋友圈',
                'desc' => '好友 = 互相关注（follows 双向）',
                'items' => [
                    'im.moment.default_visibility' => ['默认可见范围', 'enum:public,friends,private', ''],
                    'im.moment.max_images' => ['单条最多图片数', 'int:1-9', ''],
                    'im.moment.review' => ['评论先审后发', 'bool', '预留开关'],
                ],
            ],
            'call' => [
                'title' => '通话与 RTC（复用 LiveKit）',
                'desc' => 'RTC 配置改动下次发起通话生效，无需发版',
                'items' => [
                    'im.call.timeout_seconds' => ['呼叫超时 (秒)', 'int:10-300', ''],
                    'im.call.max_minutes' => ['单次通话最长 (分钟)', 'int:1-600', ''],
                    'im.call.group_enabled' => ['允许群通话', 'bool', ''],
                    'im.call.livekit_url' => ['LiveKit 地址', 'string', ''],
                    'im.call.livekit_key' => ['LiveKit API Key', 'string', ''],
                    'im.call.livekit_secret' => ['LiveKit Secret', 'string', '不下发给客户端'],
                ],
            ],
            'public_room' => [
                'title' => '公共群',
                'desc' => '',
                'items' => [
                    'im.public_room.name' => ['显示名称', 'string', ''],
                    'im.public_room.notice' => ['公告', 'string', ''],
                ],
            ],
        ];
    }

    /** 调 im-server 内部接口；不可达返回 null（调用方回退直连 DB） */
    protected function bridge(string $method, string $path, array $body = []): ?array
    {
        $base = rtrim((string)env('IM_SERVER_URL', 'http://127.0.0.1:3001'), '/');
        $secret = (string)env('IM_INTERNAL_SECRET', '');
        $ch = curl_init($base . $path);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 4,
            CURLOPT_CONNECTTIMEOUT => 2,
            CURLOPT_CUSTOMREQUEST => strtoupper($method),
            CURLOPT_HTTPHEADER => [
                'Content-Type: application/json',
                'Accept: application/json',
                'X-IM-Internal-Secret: ' . $secret,
            ],
        ]);
        if (strtoupper($method) !== 'GET') {
            curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body, JSON_UNESCAPED_UNICODE));
        }
        $raw = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($raw === false) {
            return null;
        }
        $json = json_decode((string)$raw, true);
        return ['status' => $code, 'json' => is_array($json) ? $json : null];
    }

    protected function tableExists(string $table): bool
    {
        try {
            return DB::getSchemaBuilder()->hasTable($table);
        } catch (\Throwable $e) {
            return false;
        }
    }

    /* ------------------------------------------------------------ 概览 */

    public function overview()
    {
        $c = fn(string $sql, array $bind = []) => (int)(DB::selectOne($sql, $bind)->c ?? 0);
        $today = date('Y-m-d 00:00:00');
        $stats = [
            'users' => $c('SELECT COUNT(*) AS c FROM users WHERE status = 1'),
            'dm_today' => $c('SELECT COUNT(*) AS c FROM direct_messages WHERE created_at >= ?', [$today]),
            'group_today' => $c('SELECT COUNT(*) AS c FROM chat_group_messages WHERE created_at >= ?', [$today]),
            'groups' => $c('SELECT COUNT(*) AS c FROM chat_groups WHERE status = 1'),
            'files_active' => $this->tableExists('im_files') ? $c('SELECT COUNT(*) AS c FROM im_files WHERE expired_at IS NULL') : 0,
            'files_expired' => $this->tableExists('im_files') ? $c('SELECT COUNT(*) AS c FROM im_files WHERE expired_at IS NOT NULL') : 0,
            'files_bytes' => $this->tableExists('im_files') ? $c('SELECT COALESCE(SUM(size),0) AS c FROM im_files') : 0,
            'transfer_pending' => $this->tableExists('transfers') ? $c("SELECT COUNT(*) AS c FROM transfers WHERE status = 'pending'") : 0,
            'transfer_total' => $this->tableExists('transfers') ? $c('SELECT COUNT(*) AS c FROM transfers') : 0,
            'transfer_amount' => $this->tableExists('transfers') ? (float)(DB::selectOne("SELECT COALESCE(SUM(amount),0) AS c FROM transfers WHERE status = 'accepted'")->c ?? 0) : 0,
            'moments' => $this->tableExists('moments') ? $c('SELECT COUNT(*) AS c FROM moments WHERE deleted_at IS NULL') : 0,
            'redpackets' => $c('SELECT COUNT(*) AS c FROM red_packets'),
            'banned_users' => $c('SELECT COUNT(*) AS c FROM users WHERE status <> 1'),
        ];
        $recentGroups = DB::table('chat_groups as g')->leftJoin('users as u', 'u.id', '=', 'g.owner_id')
            ->select('g.id', 'g.name', 'g.status', 'g.updated_at', 'u.nickname as owner_nickname')
            ->selectRaw('(SELECT COUNT(*) FROM chat_group_members m WHERE m.group_id = g.id AND m.status = 1) AS members')
            ->orderByDesc('g.updated_at')->limit(6)->get();
        return view('admin.im.overview', ['stats' => $stats, 'recentGroups' => $recentGroups, 'bridgeOk' => $this->bridge('GET', '/api/im/internal/stats') !== null]);
    }

    /* ------------------------------------------------------------ 配置中心 */

    public function config()
    {
        $rows = DB::table('im_config')->get();
        $saved = [];
        foreach (self::DEFAULTS as $k => $v) {
            $saved[$k] = $v;
        }
        foreach ($rows as $r) {
            if ($r->v !== null && $r->v !== '') {
                $saved[$r->k] = $r->v;
            }
        }
        return view('admin.im.config', ['catalog' => self::catalog(), 'saved' => $saved]);
    }

    public function configSave(Request $request)
    {
        $catalog = self::catalog();
        $flat = [];
        foreach ($catalog as $group) {
            foreach ($group['items'] as $key => $meta) {
                $flat[$key] = $meta;
            }
        }
        $input = (array)$request->input('cfg', []);
        $changed = [];
        foreach ($flat as $key => $meta) {
            if (!array_key_exists($key, $input)) {
                // checkbox 未勾选 = 0（仅 bool 类型；其它类型缺省视为未提交）
                if ($meta[1] === 'bool') {
                    $val = '0';
                } else {
                    continue;
                }
            } else {
                $val = is_scalar($input[$key]) ? trim((string)$input[$key]) : '';
            }
            $type = $meta[1];
            if ($type === 'bool') {
                $val = $val === '1' ? '1' : '0';
            } elseif (str_starts_with($type, 'int:')) {
                [$min, $max] = array_map('intval', explode('-', substr($type, 4)));
                if ($val === '' && strpos($key, 'ttl_days_') !== false) {
                    $val = '';
                } elseif ($val === '' && isset(self::DEFAULTS[$key])) {
                    $val = self::DEFAULTS[$key];
                } else {
                    if (!is_numeric($val)) {
                        return back()->withInput()->with('err', $meta[0] . ' 需要是数字');
                    }
                    $val = (string)max($min, min($max, (int)$val));
                }
            } elseif (str_starts_with($type, 'enum:')) {
                $opts = explode(',', substr($type, 5));
                if (!in_array($val, $opts, true)) {
                    $val = $opts[0];
                }
            }
            if ($key === 'im.file.ttl_days_assistant' || $key === 'im.file.ttl_days_group' || $key === 'im.file.ttl_days_dm') {
                $val = $val === '' ? '' : (string)max(0, min(365, (int)$val));
            }
            $old = $this->configGetRaw($key);
            if ($old === '' && isset(self::DEFAULTS[$key])) {
                $old = self::DEFAULTS[$key];
            }
            if ($old !== $val) {
                $changed[$key] = $val;
            }
        }
        if (!$changed) {
            return redirect('/admin/im/config')->with('msg', '没有改动');
        }
        $grpOf = [];
        foreach ($catalog as $g => $group) {
            foreach ($group['items'] as $key => $_) {
                $grpOf[$key] = $g;
            }
        }
        foreach ($changed as $key => $val) {
            $type = str_starts_with($flat[$key][1], 'int') ? 'int' : ($flat[$key][1] === 'bool' ? 'bool' : 'string');
            DB::table('im_config')->updateOrInsert(
                ['k' => $key],
                ['v' => $val, 'group' => $grpOf[$key] ?? 'general', 'type' => $type, 'updated_at' => now()]
            );
            // 同步到 im-server（即时刷新缓存；不可达则等它 10s 自动过期）
            $this->bridge('POST', '/api/im/internal/config/set', ['k' => $key, 'v' => $val, 'group' => $grpOf[$key] ?? 'general', 'type' => $type]);
        }
        $this->logAction($request, 'im.config.save', json_encode($changed, JSON_UNESCAPED_UNICODE));
        return redirect('/admin/im/config')->with('msg', '已保存 ' . count($changed) . ' 项并下发 im-server');
    }

    protected function configGetRaw(string $key): string
    {
        $row = DB::table('im_config')->where('k', $key)->first();
        return $row ? (string)$row->v : '';
    }

    /* ------------------------------------------------------------ 群聊管理 */

    public function groups(Request $request)
    {
        $q = trim((string)$request->query('q', ''));
        $query = DB::table('chat_groups as g')->leftJoin('users as u', 'u.id', '=', 'g.owner_id')
            ->select('g.*', 'u.username as owner_username', 'u.nickname as owner_nickname')
            ->selectRaw('(SELECT COUNT(*) FROM chat_group_members m WHERE m.group_id = g.id AND m.status = 1) AS members')
            ->selectRaw('(SELECT COUNT(*) FROM chat_group_messages gm WHERE gm.group_id = g.id) AS messages')
            ->selectRaw('(SELECT COUNT(*) FROM chat_group_members m WHERE m.group_id = g.id AND m.status = 2) AS pending')
            ->orderByDesc('g.updated_at');
        if ($q !== '') {
            $query->where(function ($w) use ($q) {
                $w->where('g.name', 'like', '%' . $q . '%')->orWhere('g.id', $q)->orWhere('u.username', 'like', '%' . $q . '%');
            });
        }
        $rows = $query->limit(100)->get();
        $imQuota = (int)($this->configGetRaw('im.group.file_quota_mb') ?: 20);
        return view('admin.im.groups', ['rows' => $rows, 'q' => $q, 'imQuota' => $imQuota]);
    }

    public function groupAction(Request $request, int $id)
    {
        $action = (string)$request->input('action', '');
        $group = DB::table('chat_groups')->where('id', $id)->first();
        if (!$group) {
            return back()->with('err', '群聊不存在');
        }
        $payload = ['action' => $action, 'group_id' => $id];
        $detail = $action;
        switch ($action) {
            case 'mute_all':
                $payload['muted_all'] = (int)$request->input('muted_all', 0) ? 1 : 0;
                $detail .= ' muted_all=' . $payload['muted_all'];
                break;
            case 'set_quota':
                $payload['file_quota_mb'] = (int)$request->input('file_quota_mb', 0);
                $detail .= ' quota=' . $payload['file_quota_mb'] . 'MB';
                break;
            case 'mute_member':
                $payload['user_id'] = (int)$request->input('user_id', 0);
                $payload['minutes'] = (int)$request->input('minutes', 10);
                $detail .= ' user=' . $payload['user_id'] . ' min=' . $payload['minutes'];
                break;
            case 'kick':
                $payload['user_id'] = (int)$request->input('user_id', 0);
                $detail .= ' user=' . $payload['user_id'];
                break;
            case 'delete_message':
                $payload['message_id'] = (int)$request->input('message_id', 0);
                $detail .= ' msg=' . $payload['message_id'];
                break;
            case 'dissolve':
            case 'restore':
                break;
            default:
                return back()->with('err', '不支持的操作');
        }

        $via = 'bridge';
        $res = $this->bridge('POST', '/api/im/internal/group-action', $payload);
        if ($res === null || $res['status'] < 200 || $res['status'] >= 300) {
            // 回退直连数据库（im-server 不在线时仍可操作；客户端下次拉取生效）
            $via = 'db';
            try {
                $this->groupActionFallback($action, $id, $payload);
            } catch (\Throwable $e) {
                return back()->with('err', '操作失败：' . $e->getMessage());
            }
        }
        $this->logAction($request, 'im.group.' . $action, 'group#' . $id . ' ' . $detail . ' via=' . $via);
        return redirect('/admin/im/groups?q=' . urlencode((string)$request->query('q', '')))->with('msg', '操作已执行（' . ($via === 'bridge' ? '已推送 WS 广播' : '直连数据库') . '）');
    }

    protected function groupActionFallback(string $action, int $id, array $p): void
    {
        switch ($action) {
            case 'mute_all':
                DB::table('chat_groups')->where('id', $id)->update(['muted_all' => (int)$p['muted_all'], 'updated_at' => now()]);
                DB::table('chat_group_messages')->insert(['group_id' => $id, 'user_id' => 0, 'content' => ((int)$p['muted_all'] ? '管理员开启了全员禁言' : '管理员关闭了全员禁言'), 'type' => 'system', 'created_at' => now()]);
                break;
            case 'set_quota':
                DB::table('chat_groups')->where('id', $id)->update(['file_quota_mb' => max(0, (int)$p['file_quota_mb']), 'updated_at' => now()]);
                break;
            case 'mute_member':
                $mins = max(0, min(43200, (int)$p['minutes']));
                DB::table('chat_group_members')->where(['group_id' => $id, 'user_id' => (int)$p['user_id']])
                    ->update(['muted_until' => $mins > 0 ? now()->addMinutes($mins) : null]);
                DB::table('chat_group_messages')->insert(['group_id' => $id, 'user_id' => 0, 'content' => $mins > 0 ? ("管理员将用户{$p['user_id']}禁言 {$mins} 分钟") : ("管理员解除了用户{$p['user_id']}的禁言"), 'type' => 'system', 'created_at' => now()]);
                break;
            case 'kick':
                DB::table('chat_group_members')->where(['group_id' => $id, 'user_id' => (int)$p['user_id']])->update(['status' => 0, 'role' => 0, 'muted_until' => null]);
                break;
            case 'delete_message':
                DB::table('chat_group_messages')->where(['group_id' => $id, 'id' => (int)$p['message_id']])->delete();
                break;
            case 'dissolve':
                DB::table('chat_groups')->where('id', $id)->update(['status' => 0, 'updated_at' => now()]);
                break;
            case 'restore':
                DB::table('chat_groups')->where('id', $id)->update(['status' => 1, 'updated_at' => now()]);
                break;
        }
    }

    public function groupShow(int $id)
    {
        $group = DB::table('chat_groups as g')->leftJoin('users as u', 'u.id', '=', 'g.owner_id')
            ->select('g.*', 'u.username as owner_username', 'u.nickname as owner_nickname')
            ->where('g.id', $id)->first();
        if (!$group) {
            abort(404);
        }
        $members = DB::table('chat_group_members as m')->join('users as u', 'u.id', '=', 'm.user_id')
            ->where('m.group_id', $id)->whereIn('m.status', [1, 2])
            ->select('m.*', 'u.username', 'u.nickname', 'u.avatar')
            ->orderByRaw('(m.role = 2) DESC, (m.role = 1) DESC, m.id ASC')->get();
        $messages = DB::table('chat_group_messages as gm')->leftJoin('users as u', 'u.id', '=', 'gm.user_id')
            ->where('gm.group_id', $id)->select('gm.*', 'u.nickname as sender_nickname')
            ->orderByDesc('gm.id')->limit(40)->get();
        $files = $this->tableExists('im_files')
            ? DB::table('im_files')->where(['scene' => 'group', 'group_id' => $id])->orderByDesc('id')->limit(20)->get()
            : collect();
        return view('admin.im.group_show', ['group' => $group, 'members' => $members, 'messages' => $messages, 'files' => $files]);
    }

    /* ------------------------------------------------------------ 流水：转账 / 红包 / 礼物 / 通话 */

    public function transfers(Request $request)
    {
        if (!$this->tableExists('transfers')) {
            return view('admin.im.transfers', ['rows' => collect(), 'status' => '', 'statusCounts' => [], 'sumAccepted' => 0]);
        }
        $status = trim((string)$request->query('status', ''));
        $query = DB::table('transfers as t')
            ->leftJoin('users as a', 'a.id', '=', 't.from_id')->leftJoin('users as b', 'b.id', '=', 't.to_id')
            ->select('t.*', 'a.username as from_username', 'a.nickname as from_nickname', 'b.username as to_username', 'b.nickname as to_nickname')
            ->orderByDesc('t.id');
        if ($status !== '' && in_array($status, ['pending', 'accepted', 'refunded', 'expired'], true)) {
            $query->where('t.status', $status);
        }
        $rows = $query->limit(200)->get();
        $statusCounts = [];
        foreach (DB::table('transfers')->select('status')->selectRaw('COUNT(*) AS c')->groupBy('status')->get() as $r) {
            $statusCounts[$r->status] = (int)$r->c;
        }
        $sumAccepted = (float)(DB::selectOne("SELECT COALESCE(SUM(amount),0) AS c FROM transfers WHERE status = 'accepted'")->c ?? 0);
        if ($request->query('export') === 'csv') {
            $this->logAction($request, 'im.transfers.export', 'status=' . $status);
            $filename = 'transfers-' . date('Ymd-His') . '.csv';
            return response()->streamDownload(function () use ($rows) {
                $out = fopen('php://output', 'w');
                fwrite($out, "\xEF\xBB\xBF");
                fputcsv($out, ['ID', '状态', '付款方', '收款方', '金额', '留言', '消息ID', '创建时间', '有效期至', '收款时间', '退回时间']);
                foreach ($rows as $r) {
                    fputcsv($out, [$r->id, $r->status, $r->from_id . ':' . ($r->from_nickname ?: $r->from_username), $r->to_id . ':' . ($r->to_nickname ?: $r->to_username), $r->amount, $r->note, $r->msg_id, $r->created_at, $r->expires_at, $r->accepted_at ?: '', $r->refunded_at ?: '']);
                }
                fclose($out);
            }, $filename, ['Content-Type' => 'text/csv; charset=utf-8']);
        }
        return view('admin.im.transfers', ['rows' => $rows, 'status' => $status, 'statusCounts' => $statusCounts, 'sumAccepted' => $sumAccepted]);
    }

    public function redpackets()
    {
        $rows = DB::table('red_packets as r')->leftJoin('users as a', 'a.id', '=', 'r.from_id')
            ->leftJoin('users as b', 'b.id', '=', 'r.claimed_by')
            ->select('r.*', 'a.username as from_username', 'a.nickname as from_nickname', 'b.nickname as claimed_nickname')
            ->orderByDesc('r.id')->limit(200)->get();
        return view('admin.im.redpackets', ['rows' => $rows]);
    }

    public function gifts()
    {
        $rows = DB::table('gifts as g')->leftJoin('users as a', 'a.id', '=', 'g.from_id')->leftJoin('users as b', 'b.id', '=', 'g.to_id')
            ->select('g.*', 'a.username as from_username', 'a.nickname as from_nickname', 'b.username as to_username', 'b.nickname as to_nickname')
            ->orderByDesc('g.id')->limit(200)->get();
        return view('admin.im.gifts', ['rows' => $rows]);
    }

    public function calls()
    {
        $rows = DB::table('calls as c')->leftJoin('users as a', 'a.id', '=', 'c.caller_id')->leftJoin('users as b', 'b.id', '=', 'c.callee_id')
            ->select('c.*', 'a.username as caller_username', 'a.nickname as caller_nickname', 'b.username as callee_username', 'b.nickname as callee_nickname')
            ->orderByDesc('c.id')->limit(200)->get();
        return view('admin.im.calls', ['rows' => $rows]);
    }

    /* ------------------------------------------------------------ 朋友圈 */

    public function moments(Request $request)
    {
        if (!$this->tableExists('moments')) {
            return view('admin.im.moments', ['rows' => collect(), 'q' => '']);
        }
        $q = trim((string)$request->query('q', ''));
        $query = DB::table('moments as m')->leftJoin('users as u', 'u.id', '=', 'm.user_id')
            ->select('m.*', 'u.username', 'u.nickname')
            ->selectRaw('(SELECT COUNT(*) FROM moment_likes l WHERE l.moment_id = m.id) AS likes_count')
            ->selectRaw('(SELECT COUNT(*) FROM moment_comments c WHERE c.moment_id = m.id) AS comments_count')
            ->orderByDesc('m.id');
        if ($q !== '') {
            $query->where(function ($w) use ($q) {
                $w->where('m.content', 'like', '%' . $q . '%')->orWhere('u.nickname', 'like', '%' . $q . '%')->orWhere('m.id', $q);
            });
        }
        $rows = $query->limit(100)->get();
        return view('admin.im.moments', ['rows' => $rows, 'q' => $q]);
    }

    public function momentDelete(Request $request, int $id)
    {
        DB::table('moments')->where('id', $id)->update(['deleted_at' => now()]);
        $this->logAction($request, 'im.moment.delete', 'moment#' . $id);
        return back()->with('msg', '动态已删除（软删）');
    }

    public function momentRestore(Request $request, int $id)
    {
        DB::table('moments')->where('id', $id)->update(['deleted_at' => null]);
        $this->logAction($request, 'im.moment.restore', 'moment#' . $id);
        return back()->with('msg', '动态已恢复');
    }

    /* ------------------------------------------------------------ 文件 */

    public function files(Request $request)
    {
        if (!$this->tableExists('im_files')) {
            return view('admin.im.files', ['rows' => collect(), 'byScene' => [], 'scene' => '', 'bridgeOk' => false]);
        }
        $scene = trim((string)$request->query('scene', ''));
        $query = DB::table('im_files as f')->leftJoin('users as u', 'u.id', '=', 'f.uploader_id')
            ->select('f.*', 'u.username', 'u.nickname')->orderByDesc('f.id');
        if ($scene !== '') {
            $query->where('f.scene', $scene);
        }
        $rows = $query->limit(100)->get();
        $byScene = [];
        foreach (DB::table('im_files')->select('scene')->selectRaw('COUNT(*) AS c, COALESCE(SUM(size),0) AS bytes, SUM(CASE WHEN expired_at IS NULL THEN 0 ELSE 1 END) AS expired')->groupBy('scene')->get() as $r) {
            $byScene[$r->scene] = $r;
        }
        return view('admin.im.files', ['rows' => $rows, 'byScene' => $byScene, 'scene' => $scene, 'bridgeOk' => $this->bridge('GET', '/api/im/internal/stats') !== null]);
    }

    public function filesCleanup(Request $request)
    {
        $res = $this->bridge('POST', '/api/im/internal/files/cleanup', []);
        if ($res !== null && ($res['json']['ok'] ?? false)) {
            $d = $res['json'];
            $msg = '清理完成：标记过期 ' . (int)($d['marked'] ?? 0) . '，删除物理文件 ' . (int)($d['removed'] ?? 0);
        } else {
            $marked = DB::table('im_files')->whereNull('expired_at')->whereNotNull('expires_at')->where('expires_at', '<=', now())->update(['expired_at' => now()]);
            $msg = '已标记过期 ' . $marked . ' 个（im-server 未在线，仅标记；物理删除由 im-server Worker 执行）';
        }
        $this->logAction($request, 'im.files.cleanup', $msg);
        return back()->with('msg', $msg);
    }
}
