import torch
import torch.nn as nn


class CoordAtt(nn.Module):
    def __init__(self, channels, reduction=32):
        super().__init__()
        self.pool_h = nn.AdaptiveAvgPool2d((None, 1))
        self.pool_w = nn.AdaptiveAvgPool2d((1, None))
        mip = max(8, channels // reduction)

        self.conv1 = nn.Conv2d(channels, mip, kernel_size=1, stride=1, padding=0, bias=False)
        self.bn1 = nn.BatchNorm2d(mip)
        self.act = nn.SiLU(inplace=True)

        self.conv_h = nn.Conv2d(mip, channels, kernel_size=1, stride=1, padding=0, bias=True)
        self.conv_w = nn.Conv2d(mip, channels, kernel_size=1, stride=1, padding=0, bias=True)
        nn.init.constant_(self.conv_h.bias, 2.0)
        nn.init.constant_(self.conv_w.bias, 2.0)

    def forward(self, x):
        identity = x
        _, _, h, w = x.size()
        x_h = self.pool_h(x)
        x_w = self.pool_w(x).permute(0, 1, 3, 2)

        y = torch.cat([x_h, x_w], dim=2)
        y = self.act(self.bn1(self.conv1(y)))

        x_h, x_w = torch.split(y, [h, w], dim=2)
        x_w = x_w.permute(0, 1, 3, 2)

        a_h = self.conv_h(x_h).sigmoid()
        a_w = self.conv_w(x_w).sigmoid()
        return identity * a_h * a_w


class AttnWrappedBlock(nn.Module):
    def __init__(self, orig_block, out_channels, reduction=32):
        super().__init__()
        self.block = orig_block
        self.attn = CoordAtt(out_channels, reduction=reduction)
        self.i = getattr(orig_block, "i", -1)
        self.f = getattr(orig_block, "f", -1)
        self.type = getattr(orig_block, "type", type(orig_block).__name__)
        self.np = sum(p.numel() for p in self.parameters())

    def forward(self, x):
        return self.attn(self.block(x))
